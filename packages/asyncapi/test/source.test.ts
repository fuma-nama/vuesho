// The pages of the sources of `createAsyncAPI()`, as `test/index.test.ts` of Fumadocs checks its files.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { createAsyncAPI, type AsyncAPISourceOptions } from "../src";

const cwd = fileURLToPath(new URL("./", import.meta.url));
const streetlights = path.join(cwd, "fixtures/streetlights.yaml");

/** The pages of the static source of the fixture: their paths, their data and the props of their bodies. */
async function pagesOf(options: AsyncAPISourceOptions) {
  const files = await createAsyncAPI({ input: { streetlights } }).staticSource(options).files();
  return files.map((file) => {
    const {
      title,
      description,
      [Symbol.for("vuesho:api-docs")]: page,
    } = file.data as Record<PropertyKey, unknown>;
    const { meta, props } = page as { meta: unknown; props: unknown };
    return { path: file.path, title, description, meta, props };
  });
}

describe("the pages", () => {
  test("a page per operation, with its action", async () => {
    expect(await pagesOf({ per: "operation" })).toEqual([
      {
        path: "receiveLightMeasurement.md",
        title: "Receive light measurement",
        description: undefined,
        meta: { action: "receive" },
        props: {
          document: "streetlights",
          operations: [{ id: "receiveLightMeasurement", action: "receive" }],
          showDescription: false,
        },
      },
      {
        path: "sendLightMeasurement.md",
        title: "Send light measurement",
        description: undefined,
        meta: { action: "send" },
        props: {
          document: "streetlights",
          operations: [{ id: "sendLightMeasurement", action: "send" }],
          showDescription: false,
        },
      },
    ]);
  });

  test("a page per tag, with the description of the tag", async () => {
    expect(await pagesOf({ per: "tag" })).toEqual([
      {
        path: "lighting.md",
        title: "Lighting",
        description: "Operations related to streetlights",
        meta: { action: undefined },
        props: {
          document: "streetlights",
          operations: [
            { id: "receiveLightMeasurement", action: "receive" },
            { id: "sendLightMeasurement", action: "send" },
          ],
          showTitle: true,
          showDescription: true,
        },
      },
    ]);
  });

  test("a page per document keeps its description, and renders those of its operations", async () => {
    const [page] = await pagesOf({ per: "file" });
    expect(page).toMatchObject({
      path: "streetlights.md",
      description: "The Smartylighting Streetlights API allows you to manage streetlights.",
    });
    expect(page!.props).toMatchObject({ showTitle: true, showDescription: true });
  });
});

describe("the pages of other documents", () => {
  const document = {
    asyncapi: "3.0.0",
    info: { title: "Shop", version: "1.0.0", tags: [{ name: "orders" }] },
    channels: { orders: { address: "/orders" } },
    operations: {
      onOrder: {
        action: "receive",
        channel: { $ref: "#/channels/orders" },
        tags: [{ name: "orders" }, { $ref: "#/info/tags/0" }],
      },
    },
  };

  test("an operation that lists a tag twice is on the page of the tag once", async () => {
    const files = await createAsyncAPI({ input: { shop: document as never } })
      .staticSource({ per: "tag" })
      .files();
    const props = (files[0]!.data as Record<PropertyKey, { props: { operations: unknown[] } }>)[
      Symbol.for("vuesho:api-docs")
    ]!.props;
    expect(props.operations).toEqual([{ id: "onOrder", action: "receive" }]);
  });

  test("a page per document is named by its ID, which may hold a `.`", async () => {
    const input = { "shop.v1": document as never, "shop.v2": document as never };
    const files = await createAsyncAPI({ input }).staticSource({ per: "file" }).files();
    expect(files.map((file) => file.path)).toEqual(["shop.v1.md", "shop.v2.md"]);
  });
});

describe("createAsyncAPI()", () => {
  test("sources work without `this`", async () => {
    const { staticSource } = createAsyncAPI({ input: { streetlights } });
    const files = await staticSource({ per: "file" }).files();

    expect(files.map((item) => item.path)).toEqual(["streetlights.md"]);
  });

  test("refuses documents not listed in input", async () => {
    const server = createAsyncAPI({ input: [streetlights] });

    expect(server.ids).toEqual(["streetlights"]);
    await expect(server.get("./asyncapi.yaml")).rejects.toThrow("isn't in `input`");
    await expect(server.get("constructor")).rejects.toThrow("isn't in `input`");
  });

  test("refuses AsyncAPI 2, with the command that converts it", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vuesho-asyncapi-"));
    const file = path.join(dir, "old.yaml");
    writeFileSync(file, "asyncapi: 2.6.0\ninfo: { title: Old, version: '1' }\nchannels: {}\n");
    try {
      await expect(createAsyncAPI({ input: [file] }).get("old")).rejects.toThrow(
        `[Vuesho] The AsyncAPI document "old" (${file}) is AsyncAPI 2.6.0, and only AsyncAPI 3 is supported: convert it with \`npx @asyncapi/cli convert\`.`,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
