import { createServer, get, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, expect, test } from "vitest";
import { createOpenAPI } from "../src";
import { createProxy, type Proxy } from "../src/proxy";

let hits = 0;
const server = createServer(async (req, res) => {
  hits++;
  res.setHeader("access-control-allow-credentials", "true");
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("clear-site-data", '"cookies"');
  res.setHeader("strict-transport-security", "max-age=31536000");
  res.setHeader("set-cookie", ["a=1", "b=2"]);
  if (req.url === "/never") return;
  if (req.url === "/999") res.writeHead(999);
  if (req.url === "/same") res.writeHead(302, { location: "/" });
  if (req.url === "/moved") res.writeHead(302, { location: "/" });
  if (req.url === "/cross") res.writeHead(302, { location: `http://127.0.0.1:${port}/` });

  let body = "";
  for await (const chunk of req) body += chunk;
  res.end(
    JSON.stringify({
      method: req.method === "GET" ? undefined : req.method,
      authorization: req.headers.authorization,
      cookie: req.headers.cookie,
      body: body || undefined,
    }),
  );
});
await new Promise<void>((resolve) => server.listen(0, resolve));
const { port } = server.address() as AddressInfo;

afterAll(() => {
  server.close();
});

function request(proxy: Proxy, url: string, init?: RequestInit, method?: string) {
  const proxyUrl = new URL("https://docs.example.com/api/proxy");
  proxyUrl.searchParams.set("url", url);
  if (method) proxyUrl.searchParams.set("method", method);
  return proxy.handle(new Request(proxyUrl, init));
}

test("refuses private networks with `public`", async () => {
  const proxy = createProxy({ allowedOrigins: "public" });
  const before = hits;

  for (const host of [
    "localhost",
    "127.0.0.1",
    "0.0.0.0",
    "192.0.0.192",
    "240.0.0.1",
    "[::1]",
    "[::ffff:127.0.0.1]",
    // This host never resolves, and must look the same as a private host.
    "nonexistent.invalid",
  ]) {
    const res = await request(proxy, `http://${host}:${port}`);
    // The message names the host as the connection resolves it, without the brackets of an IPv6 address.
    const hostname = new URL(`http://${host}`).hostname.replace(/^\[(.*)\]$/, "$1");
    expect(res.status).toBe(400);
    expect(await res.json()).toBe(
      `[Vuesho] The host "${hostname}" doesn't resolve to a public address: add its origin to \`allowedOrigins\` of the proxy to reach a private host.`,
    );
  }
  const file = await request(proxy, "file:///etc/passwd");
  expect(file.status).toBe(400);
  expect(await file.json()).toBe(`[Vuesho] The proxy doesn't allow the origin "null".`);
  expect(hits).toBe(before);
});

test("never reuses connections opened elsewhere", async () => {
  // This leaves a keep-alive socket to the server in the shared pool of `node:http`.
  await new Promise((resolve) =>
    get(`http://localhost:${port}`, (res) => res.resume().on("end", resolve)),
  );
  const before = hits;

  expect(
    (await request(createProxy({ allowedOrigins: "public" }), `http://localhost:${port}`)).status,
  ).toBe(400);
  expect(hits).toBe(before);
});

test("trusts allowed origins", async () => {
  const proxy = createProxy({ allowedOrigins: [`http://localhost:${port}`] });
  const res = await request(proxy, `http://localhost:${port}`);

  expect(res.status).toBe(200);
  expect((await request(proxy, `http://localhost:${port}/999`)).status).toBe(502);
  expect(res.headers.get("content-security-policy")).toBe("sandbox");
  expect(res.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
  for (const key of [
    "access-control-allow-credentials",
    "access-control-allow-origin",
    "clear-site-data",
    "strict-transport-security",
  ]) {
    expect(res.headers.has(key)).toBe(false);
  }
});

test("forwards request bodies", async () => {
  const proxy = createProxy({ allowedOrigins: [`http://localhost:${port}`] });

  // Streamed bodies have no `content-length`.
  for (const headers of [undefined, { "content-length": "5" }]) {
    const res = await request(proxy, `http://localhost:${port}`, {
      method: "POST",
      headers,
      body: "hello",
    });
    expect(await res.json()).toEqual({ method: "POST", body: "hello" });
  }
});

test("sends the method of `method`, keeping it across redirects", async () => {
  const proxy = createProxy({ allowedOrigins: [`http://localhost:${port}`] });
  const res = await request(
    proxy,
    `http://localhost:${port}/moved`,
    {
      method: "POST",
      body: "hello",
    },
    "QUERY",
  );
  expect(await res.json()).toEqual({ method: "QUERY", body: "hello" });

  const get = await request(proxy, `http://localhost:${port}`, { method: "POST" }, "GET");
  expect(await get.json()).toEqual({});
});

test("refuses requests `fetch()` cannot send", async () => {
  const proxy = createProxy({ allowedOrigins: [`http://localhost:${port}`] });
  const trace = await request(proxy, `http://localhost:${port}`, { method: "POST" }, "TRACE");
  expect(trace.status).toBe(400);
  const get = await request(
    proxy,
    `http://localhost:${port}`,
    { method: "POST", body: "hello" },
    "GET",
  );
  expect(get.status).toBe(400);
});

test("turns a POST into a GET on 302", async () => {
  const proxy = createProxy({ allowedOrigins: [`http://localhost:${port}`] });
  const res = await request(proxy, `http://localhost:${port}/moved`, {
    method: "POST",
    body: "hello",
  });
  expect(await res.json()).toEqual({});
});

test("leaves the built-in `fetch()` as it is", async () => {
  await request(createProxy({ allowedOrigins: "public" }), `http://localhost:${port}`);

  const res = await fetch(`http://localhost:${port}`, {
    method: "POST",
    headers: { "content-length": "5" },
    body: "hello",
  });
  expect(await res.json()).toEqual({ method: "POST", body: "hello" });
});

test("aborts when the client disconnects", async () => {
  const proxy = createProxy({ allowedOrigins: [`http://localhost:${port}`] });
  const controller = new AbortController();
  const received = new Promise<IncomingMessage>((resolve) => server.once("request", resolve));
  const res = request(proxy, `http://localhost:${port}/never`, { signal: controller.signal });

  const upstream = await received;
  controller.abort();
  await new Promise((resolve) => upstream.socket.once("close", resolve));
  expect((await res).status).toBe(500);
});

test("sends credentials to the same origin only", async () => {
  const proxy = createProxy({
    allowedOrigins: [`http://localhost:${port}`, `http://127.0.0.1:${port}`],
  });
  const init = { headers: { authorization: "Bearer token", cookie: "a=1" } };

  const same = await request(proxy, `http://localhost:${port}/same`, init);
  expect(await same.json()).toEqual({ authorization: "Bearer token", cookie: "a=1" });

  const cross = await request(proxy, `http://localhost:${port}/cross`, init);
  expect(await cross.json()).toEqual({});
});

test("reaches the public servers of the documents by default, without the cookies of the site", async () => {
  const openapi = createOpenAPI({
    input: {
      api: {
        openapi: "3.2.0",
        info: { title: "API", version: "1.0.0" },
        servers: [{ url: `http://localhost:${port}/v1` }],
        paths: {
          "/a": {
            get: {
              servers: [
                {
                  url: "https://{region}.example.com",
                  variables: { region: { default: "eu", enum: ["eu", "us"] } },
                },
              ],
            },
          },
        },
      },
    },
  });
  // `filterRequest` stops the request before it is sent, and records the headers it has.
  let cookie: string | null | undefined;
  const proxy = createProxy({
    openapi,
    filterRequest(request) {
      cookie = request.headers.get("cookie");
      return false;
    },
  });
  // A server of an operation, with a value of the enum of a variable.
  const res = await request(proxy, "https://us.example.com/a", { headers: { cookie: "a=1" } });
  expect(res.status).toBe(403);
  expect(cookie).toBeNull();
  // A server on the machine of the site, which a reader of the site would reach.
  const local = await request(proxy, `http://localhost:${port}`);
  expect(local.status).toBe(400);
  expect(await local.json()).toBe(
    `[Vuesho] The proxy doesn't allow the origin "http://localhost:${port}".`,
  );
  expect((await request(proxy, "https://example.com")).status).toBe(400);
});

test("by default, the proxy reaches the public origins of the servers of a document, its paths and operations, with each value of their variables", async () => {
  const openapi = createOpenAPI({
    input: {
      api: {
        openapi: "3.2.0",
        info: { title: "API", version: "1.0.0" },
        servers: [
          { url: "https://api.example.com/v1" },
          { url: "/relative" },
          { url: "http://localhost:3000" },
          { url: "http://api.localhost" },
          { url: "http://10.0.0.2:8080" },
          { url: "http://192.168.1.1" },
          { url: "http://[::1]:3000" },
          { url: "http://[fd00::1]" },
          { url: "http://[::ffff:127.0.0.1]" },
          { url: "http://93.184.215.14" },
        ],
        paths: {
          "/a": {
            servers: [
              {
                url: "https://{region}.example.com",
                variables: { region: { default: "eu", enum: ["eu", "us"] } },
              },
            ],
            post: { servers: [{ url: "https://upload.example.com" }] },
          },
        },
      },
    },
  });
  // `filterRequest` refuses every request the origins allow, before it is sent.
  const proxy = createProxy({ openapi, filterRequest: () => false });
  const statusOf = async (url: string) => (await request(proxy, url)).status;

  for (const origin of [
    "https://api.example.com",
    "http://93.184.215.14",
    "https://eu.example.com",
    "https://us.example.com",
    "https://upload.example.com",
  ]) {
    expect(await statusOf(`${origin}/a`), origin).toBe(403);
  }
  for (const origin of [
    "https://docs.example.com",
    "http://localhost:3000",
    "http://api.localhost",
    "http://10.0.0.2:8080",
    "http://192.168.1.1",
    "http://[::1]:3000",
    "http://[fd00::1]",
    "http://[::ffff:127.0.0.1]",
    "https://ap.example.com",
  ]) {
    expect(await statusOf(`${origin}/a`), origin).toBe(400);
  }
});

test("`overrides` change the request before it is sent, and the response before it returns", async () => {
  const proxy = createProxy({
    allowedOrigins: [`http://localhost:${port}`],
    overrides: {
      request(request) {
        const headers = new Headers(request.headers);
        headers.set("authorization", "Bearer server");
        return new Request(request, { headers });
      },
      response: (response) =>
        new Response(response.body, { status: 202, headers: { "x-proxied": "yes" } }),
    },
  });
  const res = await request(proxy, `http://localhost:${port}`, { method: "POST", body: "hello" });

  expect(res.status).toBe(202);
  expect(res.headers.get("x-proxied")).toBe("yes");
  expect(await res.json()).toEqual({
    method: "POST",
    authorization: "Bearer server",
    body: "hello",
  });
});

test("works with the global dispatcher of undici", async () => {
  const { Agent, getGlobalDispatcher, setGlobalDispatcher } = await import("undici");
  const previous = getGlobalDispatcher();
  // Apps install a dispatcher like this, such as `EnvHttpProxyAgent`.
  const agent = new Agent();
  setGlobalDispatcher(agent);
  try {
    const proxy = createProxy({ allowedOrigins: [`http://localhost:${port}`] });
    const res = await request(proxy, `http://localhost:${port}`, {
      method: "POST",
      headers: { "content-length": "5" },
      body: "hello",
    });

    expect(await res.json()).toEqual({ method: "POST", body: "hello" });
  } finally {
    setGlobalDispatcher(previous);
    await agent.close();
  }
});
