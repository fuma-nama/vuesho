// `allowedOrigins: "public"` sends requests with `node:http`, against a server that this file counts as public.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { afterAll, expect, test, vi } from "vitest";
import { createProxy } from "../src/proxy";

// `127.0.0.1` is public here, so the proxy reaches the server of the test.
vi.mock("node:net", async (importOriginal) => {
  const net = await importOriginal<typeof import("node:net")>();
  class BlockList extends net.BlockList {
    override check(address: string | import("node:net").SocketAddress, type?: "ipv4" | "ipv6") {
      if (typeof address !== "string") return super.check(address);
      return address !== "127.0.0.1" && super.check(address, type);
    }
  }
  return { ...net, default: { ...net, BlockList }, BlockList };
});

const server = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  res.setHeader("set-cookie", ["a=1"]);
  res.setHeader("x-upstream", "yes");
  if (req.url === "/gzip") {
    res.writeHead(200, { "content-encoding": "gzip", "content-type": "text/plain" });
    res.end(gzipSync("decoded"));
  } else if (req.url === "/empty") {
    res.writeHead(204).end();
  } else {
    res.writeHead(201, { "content-type": "application/json" });
    res.end(JSON.stringify({ method: req.method, body, host: req.headers.host }));
  }
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address() as AddressInfo;
afterAll(() => {
  server.close();
});

const proxy = createProxy({ allowedOrigins: "public" });
function request(path: string, init?: RequestInit) {
  const url = new URL("https://docs.example.com/api/proxy");
  url.searchParams.set("url", `http://127.0.0.1:${port}${path}`);
  return proxy.handle(new Request(url, init));
}

test("forwards the request and the response, without the cookies", async () => {
  const res = await request("/", {
    method: "POST",
    body: "hello",
    headers: { host: "docs.example.com", connection: "keep-alive" },
  });

  expect(res.status).toBe(201);
  expect(res.headers.get("x-upstream")).toBe("yes");
  expect(res.headers.get("set-cookie")).toBeNull();
  expect(await res.json()).toEqual({ method: "POST", body: "hello", host: `127.0.0.1:${port}` });
});

test("decodes the body, as `fetch()` does", async () => {
  const res = await request("/gzip");

  expect(res.headers.get("content-encoding")).toBeNull();
  expect(await res.text()).toBe("decoded");
});

test("forwards a response without a body", async () => {
  const res = await request("/empty");

  expect(res.status).toBe(204);
  expect(await res.text()).toBe("");
});
