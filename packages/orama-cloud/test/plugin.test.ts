import { afterEach, expect, test, vi } from "vitest";
import { createSite, type AppShape, type Plugin, type SourceFile } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { buildIndexDefault } from "vuesho/search";
import { getSearchDialogProps, serve } from "@vuesho/testing/serve";
import { oramaCloudPlugin } from "../src";

// Tests the options the plugin gives its dialog, and the documents a build writes to the datasource.

const calls: { method: string; args: unknown }[] = [];
vi.mock("@orama/core", () => ({
  OramaCloud: class {
    constructor(args: unknown) {
      calls.push({ method: "client", args });
    }
    index = {
      set: (id: string) => {
        calls.push({ method: "set", args: id });
        return {
          transaction: {
            open: async () => void calls.push({ method: "open", args: null }),
            insertDocuments: async (args: unknown) =>
              void calls.push({ method: "insertDocuments", args }),
            commit: async () => void calls.push({ method: "commit", args: null }),
          },
        };
      },
    };
  },
}));
afterEach(() => {
  calls.length = 0;
});

const files: SourceFile<{ pageData: { title?: string }; metaData: {} }>[] = [
  { type: "page", path: "index.md", data: { title: "Introduction" } },
  { type: "page", path: "guide/install.md", data: { title: "Installation" } },
  { type: "meta", path: "guide/meta.json", data: { title: "Guide" } },
];

/** the headings and text of each page, as a content source gives them */
const content: Plugin = {
  name: "content",
  getPageStructuredData: (page) =>
    page.url.endsWith("/guide/install")
      ? {
          headings: [{ id: "requirements", content: "Requirements" }],
          contents: [{ heading: "requirements", content: "Node.js 24 or later is required." }],
        }
      : undefined,
};

const options = { projectId: "P", apiKey: "public-key", datasource: "ds" };

/** Two languages, which type the values of each language of a plugin of the site. */
const twoLanguages = defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" });
/** A site of the two languages, for a plugin made before the site that types it. */
type TwoLanguages = AppShape & { lang: "en" | "cn" };

/** A site with `plugin`, which serves and builds it, with the options it gives the search dialog of a language. */
function siteOf(plugin: Plugin<any>, languages?: string[]) {
  const i18n = languages && defineI18n({ languages, defaultLanguage: languages[0]! });
  const served = serve(createSite({ files }, { i18n }).plugins(content, plugin));
  return Object.assign(served, { dialog: (lang: string) => getSearchDialogProps(served, lang) });
}

test("the dialog receives the public key", async () => {
  const plugin = oramaCloudPlugin({ ...options, writeApiKey: "private-key" });
  const dialog = await (await siteOf(plugin)).dialog("en");
  expect(dialog).toEqual(options);
  // the private key stays on the server
  expect(JSON.stringify(dialog)).not.toContain("private-key");
});

test("a build replaces the documents of the datasource with the pages", async () => {
  await (await siteOf(oramaCloudPlugin({ ...options, writeApiKey: "private-key" }))).build();
  expect(calls.map((call) => call.method)).toEqual([
    "client",
    "set",
    "open",
    "insertDocuments",
    "commit",
  ]);
  expect(calls[0]!.args).toEqual({ projectId: "P", apiKey: "private-key" });
  expect(calls[1]!.args).toBe("ds");
  expect(calls[3]!.args).toContainEqual(
    expect.objectContaining({
      url: "/guide/install",
      breadcrumbs: ["Guide"],
      section: "Requirements",
      content: "Node.js 24 or later is required.",
    }),
  );
});

test("the other fields `buildIndex` returns are in every document of the page", async () => {
  const plugin = oramaCloudPlugin({
    ...options,
    writeApiKey: "private-key",
    async buildIndex(page) {
      return { ...(await buildIndexDefault.call(this, page)), version: "v2" };
    },
  });
  await (await siteOf(plugin)).build();
  const documents = calls.find((call) => call.method === "insertDocuments")!.args as {
    version?: string;
  }[];
  expect(documents.length).toBeGreaterThan(1);
  for (const document of documents) expect(document.version).toBe("v2");
});

test("`deploy: false` uploads the documents and leaves the live index", async () => {
  await (
    await siteOf(oramaCloudPlugin({ ...options, writeApiKey: "private-key", deploy: false }))
  ).build();
  expect(calls.map((call) => call.method)).toEqual(["client", "set", "open", "insertDocuments"]);
});

test("on a site with languages, `datasource` names the datasource of each one", async () => {
  const datasource = { en: "ds-en", cn: "ds-cn" };
  const plugin = oramaCloudPlugin<TwoLanguages>({
    ...options,
    datasource,
    writeApiKey: "private-key",
  });
  const started = siteOf(plugin, ["en", "cn"]);
  expect((await started.dialog("cn")).datasource).toBe("ds-cn");
  await started.build();
  const sets = calls.filter((call) => call.method === "set").map((call) => call.args);
  expect(sets).toEqual(["ds-en", "ds-cn"]);

  createSite({ files }, { i18n: twoLanguages }).plugins(
    // @ts-expect-error: `cn` has no datasource
    oramaCloudPlugin({ ...options, datasource: { en: "ds-en" } }),
  );
});

// The plugin fills it through `syncIndexes()` of the core, whose tests cover an empty key.
test("a build without `writeApiKey` leaves the datasource to the site", async () => {
  await (await siteOf(oramaCloudPlugin(options))).build();
  expect(calls).toEqual([]);
});
