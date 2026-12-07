import { execFileSync } from "node:child_process";
import { describe, expect, test } from "vitest";
import {
  csharp,
  curl,
  go,
  java,
  javascript,
  python,
  ruby,
  rust,
  type RequestData,
} from "@vuesho/openapi/requests";
import { defaultAdapters } from "../src/requests/media";

function runJavaScript(code: string): [string, RequestInit] {
  const calls: [string, RequestInit][] = [];
  new Function("fetch", code)((url: string, init: RequestInit) => void calls.push([url, init]));
  expect(calls).toHaveLength(1);
  return calls[0]!;
}

function runCurl(code: string): string[] {
  const print = `curl() { for arg in "$@"; do printf '%s\\0' "$arg"; done; }`;
  const out = execFileSync("sh", ["-c", `${print}\n${code}`], { encoding: "utf8" });
  return out.split("\0").slice(0, -1);
}

describe("Code Sample Generators", () => {
  const _data: RequestData = {
    path: {
      test: { value: "hello_world" },
    },
    body: {
      id: "id",
      note: 'it\'s "quoted" \\ `a` ${b}',
    },
    bodyMediaType: "application/json",
    method: "get",
    cookie: {
      mode: { value: "light" },
    },
    header: {
      authorization: { value: "Bearer" },
      "if-none-match": { value: '"etag"' },
    },
    query: {
      search: { values: ["ai"] },
    },
  };

  const url = "http://localhost:8080/hello_world?search=ai";
  const data = { ..._data, url };

  const multipart = {
    ...data,
    method: "post",
    body: { name: "Mars", image: "@mars.jpg" },
    bodyMediaType: "multipart/form-data",
  } satisfies typeof data;

  const text = {
    ...data,
    method: "post",
    body: '  "quoted" """" `${x}` \\ "# \n\ttabbed\t\nends with ""',
    bodyMediaType: "text/plain",
  } satisfies typeof data;

  const query = { ...data, method: "query" } satisfies typeof data;

  const context = {
    mediaAdapters: defaultAdapters,
    custom: null,
  };

  test.each([
    ["Go", go, "go"],
    ["cURL", curl, "bash"],
    ["Python", python, "py"],
    ["JavaScript", javascript, "js"],
    ["C#", csharp, "cs"],
    ["Java", java, "java"],
    ["Rust", rust, "rs"],
    ["Ruby", ruby, "rb"],
  ] as const)("%s", async (_, generator, ext) => {
    await expect(generator.generate(data, context)).toMatchFileSnapshot(
      `./out/samples/1.${ext}.snap`,
    );
    await expect(generator.generate(multipart, context)).toMatchFileSnapshot(
      `./out/samples/multipart.${ext}.snap`,
    );
    await expect(generator.generate(text, context)).toMatchFileSnapshot(
      `./out/samples/text.${ext}.snap`,
    );
    await expect(generator.generate(query, context)).toMatchFileSnapshot(
      `./out/samples/query.${ext}.snap`,
    );
  });

  const headers = { authorization: "Bearer", "if-none-match": '"etag"', cookie: "mode=light" };
  const curlStart = (method: string) => [
    "-X",
    method,
    url,
    "-H",
    "authorization: Bearer",
    "-H",
    'if-none-match: "etag"',
    "--cookie",
    "mode=light",
  ];

  test("the JavaScript sample sends the method, the headers and the body of the request", () => {
    expect(runJavaScript(javascript.generate(data, context))).toEqual([
      url,
      {
        method: "GET",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(data.body),
      },
    ]);
    expect(runJavaScript(javascript.generate(text, context))).toEqual([
      url,
      { method: "POST", headers: { "Content-Type": "text/plain", ...headers }, body: text.body },
    ]);
    expect(runJavaScript(javascript.generate(query, context))).toEqual([
      url,
      {
        method: "QUERY",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(data.body),
      },
    ]);
    const [, init] = runJavaScript(javascript.generate(multipart, context));
    expect({ ...init, body: [...(init.body as FormData).entries()] }).toEqual({
      method: "POST",
      headers,
      body: [
        ["name", "Mars"],
        ["image", "@mars.jpg"],
      ],
    });
  });

  test("the cURL sample sends the method, the headers and the body of the request", () => {
    const json = ["-H", "Content-Type: application/json", "-d", JSON.stringify(data.body, null, 2)];
    expect(runCurl(curl.generate(data, context))).toEqual([...curlStart("GET"), ...json]);
    expect(runCurl(curl.generate(text, context))).toEqual([
      ...curlStart("POST"),
      "-H",
      "Content-Type: text/plain",
      "-d",
      text.body,
    ]);
    expect(runCurl(curl.generate(query, context))).toEqual([...curlStart("QUERY"), ...json]);
    expect(runCurl(curl.generate(multipart, context))).toEqual([
      ...curlStart("POST"),
      "-F",
      "name=Mars",
      "-F",
      "image=@mars.jpg",
    ]);
  });

  test("cURL encodes the body in the format of its media adapter", () => {
    for (const bodyMediaType of [
      "application/merge-patch+json",
      "application/json; charset=utf-8",
    ]) {
      expect(runCurl(curl.generate({ ...data, bodyMediaType }, context)).slice(-3)).toEqual([
        `Content-Type: ${bodyMediaType}`,
        "-d",
        JSON.stringify(data.body, null, 2),
      ]);
    }
  });

  test.each([
    ["application/merge-patch+json", 'Encoding.UTF8, "application/merge-patch+json")'],
    [
      "application/merge-patch+json; charset=utf-8",
      'Encoding.UTF8, "application/merge-patch+json")',
    ],
  ])("C# keeps the declared media type %s", (bodyMediaType, expected) => {
    const sample = csharp.generate({ ...data, method: "patch", bodyMediaType }, context);
    expect(sample).toContain(expected);
    expect(sample).toContain("HttpMethod.Patch");
    expect(sample).toContain('"id": "id"');
  });

  test("form urlencoded bodies send the same fields in every language as the playground", () => {
    const form = {
      ...data,
      method: "post",
      body: {
        name: "Rex",
        age: 0,
        vaccinated: false,
        nickname: "",
        owner: null,
        tags: ["a", "b"],
        meta: { a: 1 },
      },
      bodyMediaType: "application/x-www-form-urlencoded",
    } satisfies typeof data;
    const encoded =
      "name=Rex&age=0&vaccinated=false&nickname=&tags=a&tags=b&meta=%7B%22a%22%3A1%7D";

    expect(defaultAdapters["application/x-www-form-urlencoded"].encode(form).toString()).toBe(
      encoded,
    );
    for (const generator of [go, curl, python, javascript, csharp, java, rust, ruby]) {
      expect(generator.generate(form, context)).toContain(encoded);
    }
  });

  test.each([
    [{ id: 1 }, '{"id":1}'],
    [[{ id: 1 }, { id: 2 }], '{"id":1}\n{"id":2}'],
    ['{"id":1}\n{"id":2}', '{"id":1}\n{"id":2}'],
  ])("cURL sends the NDJSON body of the playground (%j)", (body, expected) => {
    const request = {
      ...data,
      method: "post",
      body,
      bodyMediaType: "application/x-ndjson",
    } satisfies typeof data;

    expect(runCurl(curl.generate(request, context)).at(-1)).toBe(expected);
    expect(defaultAdapters["application/x-ndjson"].encode(request)).toBe(expected);
  });
});

test("multipart code usages send one part per array item, like the playground", () => {
  const upload: RequestData & { url: string } = {
    method: "post",
    url: "https://api.example.com/upload",
    path: {},
    query: {},
    header: {},
    cookie: {},
    body: { name: "Mars", files: ["@a.jpg", "@b.jpg"], meta: { a: 1 } },
    bodyMediaType: "multipart/form-data",
  };
  const context = { mediaAdapters: defaultAdapters, custom: null };

  const parts = defaultAdapters["multipart/form-data"].encode({ body: upload.body }) as FormData;
  expect([...parts.entries()]).toEqual([
    ["name", "Mars"],
    ["files", "@a.jpg"],
    ["files", "@b.jpg"],
    ["meta", '{"a":1}'],
  ]);

  expect(curl.generate(upload, context)).toContain(
    `-F 'files=@a.jpg' \\\n  -F 'files=@b.jpg' \\\n  -F 'meta={"a":1}'`,
  );
  expect(javascript.generate(upload, context)).toContain(
    'body.append("files", "@a.jpg")\nbody.append("files", "@b.jpg")',
  );
  expect(python.generate(upload, context)).toContain(
    '  ("files", (None, "@a.jpg")),\n  ("files", (None, "@b.jpg")),',
  );
  expect(go.generate(upload, context)).toContain(
    'mp.WriteField("files", "@a.jpg")\n  mp.WriteField("files", "@b.jpg")',
  );
  expect(csharp.generate(upload, context)).toContain(
    'body.Add(new StringContent("@a.jpg"), "files");\nbody.Add(new StringContent("@b.jpg"), "files");',
  );
  expect(rust.generate(upload, context)).toContain(
    '.text("files", "@a.jpg")\n    .text("files", "@b.jpg")',
  );
  expect(java.generate(upload, context)).toContain(
    String.raw`name=\"files\"\r\n\r\n@a.jpg\r\n--form-data-boundary\r\nContent-Disposition: form-data; name=\"files\"\r\n\r\n@b.jpg`,
  );
});
