import { expect, test, vi } from "vitest";
import { createSite } from "vuesho/config";
import { listBuiltPlugins, serve } from "@vuesho/testing/serve";
import { readBuildPlugins, writeProject } from "@vuesho/testing/project";
import { createSanity, sanityPlugin } from "../src";
import { LIVE_DATA, LIVE_ROUTE } from "../src/live";
import { fakeSanity } from "./fixtures/sanity";

// Records whether the module of the preview loads, which a site without it never needs.
const loaded = vi.hoisted(() => ({ preview: false }));
vi.mock("../src/preview", async (importOriginal) => {
  loaded.preview = true;
  return await importOriginal();
});

test("the code of the preview loads only for a request of a preview, and the routes of the changes exist only with `preview` or `live`", async () => {
  const fake = fakeSanity();
  const plain = createSanity({ client: fake.client, docType: "docs" });
  const get = serve(createSite(plain.source()).plugins(sanityPlugin()));
  expect((await get("/install")).status).toBe(200);
  // A site without either has no route of the changes, nor the data route of the streams the pages follow.
  for (const path of [
    "/api/sanity/preview",
    "/api/sanity/preview/disable",
    LIVE_ROUTE,
    LIVE_DATA,
  ]) {
    expect((await get(path)).status, path).toBe(404);
  }
  expect(loaded.preview).toBe(false);

  const sanity = createSanity({ client: fake.client, docType: "docs", preview: { token: "t" } });
  const preview = serve(createSite(sanity.source()).plugins(sanityPlugin()));
  expect((await preview("/install")).status).toBe(200);
  // The pages follow no stream of Sanity without `live`.
  expect(await (await preview(LIVE_DATA)).json()).toEqual({});
  expect((await preview(LIVE_ROUTE, { method: "POST" })).status).toBe(405);
  // Only a request with the cookie of a preview reads it, so another reader loads none of its code.
  expect(loaded.preview).toBe(false);
  const cookie = `vuesho-sanity-preview=drafts.${"0".repeat(64)}`;
  expect((await preview("/install", { headers: { cookie } })).status).toBe(200);
  expect(loaded.preview).toBe(true);
});

test("the theme of the plugin follows the changes of the documents only on a site with `live` or `preview`, whose code a page loads only when it follows them", async () => {
  const fake = fakeSanity();
  const themeOf = async (options: object) => {
    const sanity = createSanity({ client: fake.client, docType: "docs", ...options });
    const built = await listBuiltPlugins(createSite(sanity.source()).plugins(sanityPlugin()));
    return built.find(({ plugin }) => plugin === "sanity")?.module;
  };
  expect(await themeOf({})).toBe("@vuesho/sanity/theme");
  expect(await themeOf({ live: true })).toBe("@vuesho/sanity/theme/live");
  expect(await themeOf({ preview: { token: "t" } })).toBe("@vuesho/sanity/theme/live");

  const { default: theme } = await import("../src/theme/index");
  const { default: liveTheme } = await import("../src/theme/live");
  expect(theme).not.toHaveProperty("slots");
  expect(liveTheme).toEqual({ ...theme, slots: { "layout-bottom": expect.any(Object) } });
});

test("the build reads the theme of the plugin from the datasets of the site", async () => {
  const themesOf = async (options: string) => {
    const root = await writeProject(
      {
        "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { createSanity, sanityPlugin } from "@vuesho/sanity";

const sanity = createSanity({ client: {}, docType: "docs"${options} });
export default createSite(sanity.source()).plugins(sanityPlugin());
`,
      },
      undefined,
      ["@vuesho/sanity"],
    );
    return (await readBuildPlugins(root)).themes;
  };
  expect(await themesOf("")).toEqual([{ plugin: "sanity", module: "@vuesho/sanity/theme" }]);
  expect(await themesOf(", live: true")).toEqual([
    { plugin: "sanity", module: "@vuesho/sanity/theme/live" },
  ]);
});
