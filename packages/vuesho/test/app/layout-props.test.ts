import { expect, test } from "vitest";
import { defineComponent, h, inject, type InjectionKey, type PropType } from "vue";
import { renderToString } from "vue/server-renderer";
import type { ContentPage } from "../../src/app/index";
import type { PluginThemeEntry, Theme } from "../../src/app/theme";
import type { ColorModeOptions } from "../../src/site/color-mode";
import type { Plugin } from "../../src/site/plugin";
import type { LayoutProps } from "../../src/site/plugin";
import { createSite } from "../../src/site/site";
import type { PageContent } from "../../src/site/types";
import { toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import { baseTheme } from "../../src/theme";
import Docs from "../../src/theme/layouts/Docs";
import { serve } from "@vuesho/testing/serve";
import { createContentPage, createTestApp } from "@vuesho/testing/app";

// What `enhanceApp` provides, which `layoutProps` injects.
const titleKey: InjectionKey<string> = Symbol("title");

const extended: Theme = {
  layoutProps: () => ({
    nav: { title: "Extended theme" },
    colorModeSwitch: { mode: "light-dark-system" },
  }),
};
const panel = (text: string) => defineComponent(() => () => h("p", { "data-panel": "" }, text));
const ofPlugin: Theme = {
  layoutProps: () => ({
    nav: { title: "Plugin theme" },
    links: [{ text: "Plugin", url: "/p" }],
    aiChat: { open: false, onOpenChange() {}, panel: panel("Panel of the plugin"), trigger: true },
  }),
};

/** A theme whose pages render in the docs layout, with the layout props its layout component passes. */
const themeOf = (
  layoutProps: object,
  own: Theme = {},
  extendsThemes = [baseTheme, extended],
): Theme => ({
  ...own,
  extends: extendsThemes,
  layouts: {
    default: defineComponent({
      props: { page: { type: Object as PropType<ContentPage>, required: true } },
      setup: (props) => () => h(Docs, { page: props.page, layoutProps }),
    }),
  },
});

/** Renders the home page of a site with the layout props of the config, in the app of the theme. */
async function render(
  theme: Theme,
  config: LayoutProps = {},
  colorMode?: ColorModeOptions,
  plugins: Plugin[] = [],
) {
  const site = createSite({
    files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
  })
    .plugins(plugins)
    .config({
      ui: {
        layoutProps: {
          links: [{ text: "Server", url: "/server" }],
          nav: { title: "Server" },
          ...config,
        },
        colorMode,
      },
    });
  const get = serve(site, {
    app: { theme, plugins: [{ plugin: "acme", module: "acme/theme", theme: ofPlugin }] },
  });
  const response = await get("/");
  expect(response.status).toBe(200);
  const html = await response.text();
  return {
    html,
    /** The content of the link of the navbar title, on wide and small screens. */
    titles: [...html.matchAll(/<a [^>]*href="\/" aria-current="page"[^>]*>(.*?)<\/a>/g)].map(
      ([, title]) => title!.replace(/<!--[^>]*-->/g, ""),
    ),
    /** The links of the sidebar, then the page tree. */
    links: [...html.matchAll(/<a [^>]*data-active="[^"]*"[^>]*href="([^"]*)"/g)].map(
      ([, url]) => url,
    ),
    /** The labels of the buttons of the color mode switch. */
    switches: [...html.matchAll(/<button [^>]*aria-label="([^"]*)"[^>]*data-theme-toggle/g)]
      .map(([, label]) => label)
      .concat(
        [...html.matchAll(/<div [^>]*data-theme-toggle>(.*?)<\/div>/g)].flatMap(([, buttons]) =>
          [...buttons!.matchAll(/aria-label="([^"]*)"/g)].map(([, label]) => label),
        ),
      ),
  };
}

test("layout props merge the layout's over the themes', a later theme over an earlier one, over the config's, the layout's links replacing the shared ones, and a theme injects what the app provides", async () => {
  const site = themeOf(
    { links: [{ text: "Layout", url: "/layout" }] },
    {
      enhanceApp: ({ app }) => void app.provide(titleKey, "Site theme"),
      layoutProps() {
        const title = inject(titleKey)!;
        // A component is a value, so the site's panel wins whole over the plugin's.
        return () => ({
          nav: { title },
          links: [{ text: "Site", url: "/s" }],
          aiChat: { open: true, onOpenChange() {}, panel: panel("Panel of the site") },
        });
      },
    },
  );
  const { html, titles, links, switches } = await render(site);
  expect(titles).toEqual(["Site theme", "Site theme"]);
  // The chat merges key by key: the panel of the site, and the trigger of the plugin.
  expect(html.match(/<p data-panel>[^<]*<\/p>/g)).toEqual(["<p data-panel>Panel of the site</p>"]);
  expect(html).toMatch(/<\/svg>Ask AI<\/button>/);
  // The links of the layout replace the shared ones.
  expect(links).toEqual(["/layout", "/"]);
  // `colorModeSwitch` of a theme is the `themeSwitch` of the layouts of the UI.
  expect(switches).toEqual(["Light", "Dark", "System"]);

  // The theme of a plugin goes after the themes of `extends`.
  const shared = await render(themeOf({}));
  expect(shared.titles).toEqual(["Plugin theme", "Plugin theme"]);
  // Without links of its own, a layout shows the shared ones: the config's first, then the themes' in their order.
  expect(shared.links).toEqual(["/server", "/p", "/"]);
});

test("`colorModeSwitch` of the config sets the color mode switch of the layouts, under that of the themes", async () => {
  const plain = themeOf({}, {}, [baseTheme]);
  expect((await render(plain)).switches).toEqual(["Toggle Theme"]);
  const modes = await render(plain, { colorModeSwitch: { mode: "light-dark-system" } });
  expect(modes.switches).toEqual(["Light", "Dark", "System"]);
  const hidden = await render(plain, { colorModeSwitch: { enabled: false } });
  expect(hidden.switches).toEqual([]);
  const themed = await render(themeOf({}), { colorModeSwitch: { mode: "light-dark" } });
  expect(themed.switches).toEqual(["Light", "Dark", "System"]);
});

test("the title of the navbar is a text, or a node the server renders to HTML, like a logo", async () => {
  const titlesOf = async (nav: LayoutProps["nav"]) => {
    const site = createSite({
      files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
    }).config({ ui: { layoutProps: { nav } } });
    const get = serve(site, { app: { theme: { extends: baseTheme, layouts: { default: Docs } } } });
    const data = (await (await get(toSiteDataPath("en"))).json()) as SiteData;
    const html = await (await get("/")).text();
    const titles = [...html.matchAll(/<a [^>]*href="\/" aria-current="page"[^>]*>(.*?)<\/a>/g)];
    return {
      nav: data.layoutProps.nav,
      titles: titles.map(([, inner]) => inner!.replace(/<!--[^>]*-->/g, "")),
    };
  };
  const node = await titlesOf({ title: h("img", { src: "/logo.svg", alt: "Acme" }) });
  expect(node.nav).toEqual({ title: { html: '<img src="/logo.svg" alt="Acme">' }, url: "/" });
  const logo = '<span><img src="/logo.svg" alt="Acme"></span>';
  expect(node.titles).toEqual([logo, logo]);
  const Logo = defineComponent(() => () => h("b", "Acme"));
  expect((await titlesOf({ title: Logo })).titles).toEqual([
    "<span><b>Acme</b></span>",
    "<span><b>Acme</b></span>",
  ]);
  // A text stays a text, which Vue escapes as it renders it.
  const text = await titlesOf({ title: "A & B" });
  expect(text.nav).toEqual({ title: "A & B", url: "/" });
  expect(text.titles).toEqual(["A &amp; B", "A &amp; B"]);
});

test("`site.logo` shows before the site name in the navbar, with the base path", async () => {
  const titleOf = async (base: string) => {
    const site = createSite({
      files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
    }).config({ site: { name: "Acme", logo: "/logo.svg" } });
    const get = serve(site, {
      base,
      app: { theme: { extends: baseTheme, layouts: { default: Docs } } },
    });
    const data = (await (await get(`${base}${toSiteDataPath("en").slice(1)}`)).json()) as SiteData;
    return data.layoutProps.nav?.title;
  };

  const logo = (src: string) => ({
    html: `<span style="display: inline-flex; align-items: center; gap: 0.625rem"><img src="${src}" alt style="height: 1.5rem; width: auto">Acme</span>`,
  });
  expect(await titleOf("/")).toEqual(logo("/logo.svg"));
  expect(await titleOf("/docs/")).toEqual(logo("/docs/logo.svg"));
});

test("a fixed color mode has no switch, whatever the layout, the themes and the config give", async () => {
  const { switches } = await render(
    themeOf({ colorModeSwitch: { enabled: true, mode: "light-dark-system" } }),
    { colorModeSwitch: { enabled: true } },
    { default: "dark", fixed: true },
  );
  expect(switches).toEqual([]);
});

test("a page with its own color mode has no switch", async () => {
  const theme = themeOf({ colorModeSwitch: { enabled: true, mode: "light-dark-system" } });
  expect((await render(theme)).switches).not.toEqual([]);
  const own: Plugin = {
    name: "dark-page",
    transformPage: () => ({ colorMode: "dark" }),
  };
  expect((await render(theme, {}, undefined, [own])).switches).toEqual([]);
});

test("a theme gives part of the chat, which the layout props of another theme complete", async () => {
  const Panel = defineComponent(() => () => h("p", { id: "panel" }, "Ask the docs"));
  const ofChat: PluginThemeEntry = {
    plugin: "chat",
    module: "chat/theme",
    theme: { layoutProps: () => ({ aiChat: { open: true, onOpenChange: () => {} } }) },
  };
  const site: Theme = {
    extends: baseTheme,
    layouts: { default: Docs },
    layoutProps: () => ({ aiChat: { panel: Panel } }),
  };
  const content: PageContent = {
    url: "/",
    kind: "content",
    params: {},
    data: {},
    pageData: { title: "Home" },
    toc: [],
  };
  const warnings: string[] = [];
  const renderWith = async (plugins: PluginThemeEntry[]) => {
    const { app } = await createTestApp({ theme: site, plugins }, createContentPage(content));
    app.config.warnHandler = (message) => void warnings.push(message);
    return renderToString(app);
  };

  // The place of the chat, open, with the panel of the site.
  const chat = (await renderWith([ofChat])).match(/<aside class="([^"]*)">(.*?)<\/aside>/);
  expect(chat?.[2]).toBe(
    '<div class="flex flex-col size-full xl:w-(--fd-ai-chat-width)"><!--[--><p id="panel">Ask the docs</p><!--]--></div>',
  );
  expect(chat?.[1]?.split(" ")).not.toContain("invisible");
  expect(warnings).toEqual([]);
});
