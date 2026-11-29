import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { createSite, getSiteContext, recommendedPreset } from "vuesho/config";
import { fetchContent, serve } from "@vuesho/testing/serve";
import { createOpenAPI, openapiPlugin } from "../src";
import type { OpenAPIDocumentData } from "../src/route";

const dir = mkdtempSync(path.join(tmpdir(), "vuesho-openapi-revalidation-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
afterEach(() => vi.useRealTimers());

/** A document of one operation, whose summary is the title of its page. */
const documentOf = (summary: string) => `openapi: 3.1.0
info:
  title: Live
  version: "1.0.0"
paths:
  /things:
    get:
      operationId: listThings
      summary: ${summary}
      responses:
        "200":
          description: The things.
`;

/** A site of a dynamic source of the document in a file, with what reads it: its page, its data route and `get()`. */
function siteOf(name: string, staleTime?: number) {
  const file = path.join(dir, `${name}.yaml`);
  writeFileSync(file, documentOf("First"));
  const openapi = createOpenAPI({ input: { live: file } });
  const get = serve(
    createSite(openapi.dynamicSource({ staleTime })).plugins(openapiPlugin(), recommendedPreset()),
  );

  const read = async () => {
    const page = await fetchContent(get, "/listThings");
    const data = (await (await get("/_openapi/live.json")).json()) as OpenAPIDocumentData;
    const document = await openapi.get("live");
    return {
      page: page.pageData.title,
      data: data.document.paths?.["/things"]?.get?.summary,
      get: document.paths?.["/things"]?.get?.summary,
    };
  };

  return { file, read };
}

const every = (summary: string) => ({ page: summary, data: summary, get: summary });

test("a dynamic OpenAPI document is read again once its `staleTime` passes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const { file, read } = siteOf("stale", 60_000);
  expect(await read()).toEqual(every("First"));

  writeFileSync(file, documentOf("Second"));
  expect(await read()).toEqual(every("First"));

  vi.setSystemTime(Date.now() + 60_001);
  expect(await read()).toEqual(every("Second"));
});

test("a dynamic OpenAPI document is read again after `revalidateLoader()`", async () => {
  const { file, read } = siteOf("revalidated");
  expect(await read()).toEqual(every("First"));

  writeFileSync(file, documentOf("Second"));
  expect(await read()).toEqual(every("First"));

  await getSiteContext().revalidateLoader();
  expect(await read()).toEqual(every("Second"));
});
