import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { createSite, getSiteContext, recommendedPreset } from "vuesho/config";
import { fetchContent, serve } from "@vuesho/testing/serve";
import { createGraphQL, graphqlPlugin } from "../src";
import type { GraphQLSchemaData } from "../src/route";

const dir = mkdtempSync(path.join(tmpdir(), "vuesho-graphql-revalidation-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
afterEach(() => vi.useRealTimers());

/** A schema of one query, whose description is the description of its page, and an example of the query. */
const schemaOf = (description: string) => `type Query {\n  "${description}"\n  hello: String\n}\n`;
const exampleOf = (name: string) => `query ${name} { hello }\n`;

/** A site of a dynamic source of the schema in files, with what reads it: its page, its data route and `get()`. */
function siteOf(name: string, staleTime?: number) {
  const schema = path.join(dir, `${name}.graphql`);
  const examples = path.join(dir, `${name}-examples.graphql`);
  writeFileSync(schema, schemaOf("First"));
  writeFileSync(examples, exampleOf("FirstExample"));
  const graphql = createGraphQL({ input: { live: schema }, examples: [examples] });
  const get = serve(
    createSite(graphql.dynamicSource({ staleTime })).plugins(graphqlPlugin(), recommendedPreset()),
  );

  const read = async () => {
    const page = await fetchContent(get, "/queries/hello");
    const data = (await (await get("/_graphql/live.json")).json()) as GraphQLSchemaData;
    const loaded = await graphql.get("live");
    return {
      page: page.pageData.description,
      data: data.sdl.match(/"(\w+)"/)?.[1],
      example: data.examples["query:hello"]?.[0]?.name,
      get: loaded.sdl.match(/"(\w+)"/)?.[1],
    };
  };

  const edit = () => {
    writeFileSync(schema, schemaOf("Second"));
    writeFileSync(examples, exampleOf("SecondExample"));
  };

  return { edit, read };
}

const first = { page: "First", data: "First", example: "First Example", get: "First" };
const second = { page: "Second", data: "Second", example: "Second Example", get: "Second" };

test("a dynamic GraphQL schema and its examples are read again once its `staleTime` passes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const { edit, read } = siteOf("stale", 60_000);
  expect(await read()).toEqual(first);

  edit();
  expect(await read()).toEqual(first);

  vi.setSystemTime(Date.now() + 60_001);
  expect(await read()).toEqual(second);
});

test("a dynamic GraphQL schema and its examples are read again after `revalidateLoader()`", async () => {
  const { edit, read } = siteOf("revalidated");
  expect(await read()).toEqual(first);

  edit();
  expect(await read()).toEqual(first);

  await getSiteContext().revalidateLoader();
  expect(await read()).toEqual(second);
});
