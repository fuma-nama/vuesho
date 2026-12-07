import type { Theme } from "vuesho/client";
import { baseTheme } from "vuesho/theme";
import type { TestPage, TestSite } from "@vuesho/testing/app";
import {
  PAGE_URL,
  chatProps,
  earlierChat,
  frame,
  pageAt,
  panel,
  part,
  searchPlugin,
  views,
} from "../../vuesho/test/ui/layouts";
import FluxLayout from "../src/theme/Flux";

export const cases = {
  flux: { extends: baseTheme, views, layouts: { default: FluxLayout } },
  fluxParts: {
    extends: baseTheme,
    views,
    layouts: { default: FluxLayout },
    slots: {
      "nav-title": part("Title of the theme"),
      "tab-dropdown": part("Tabs of the theme"),
      "navigation-panel": panel,
      "layout-container": frame("Layout of the theme"),
    },
  },
  fluxChat: {
    extends: [baseTheme, earlierChat],
    views,
    layouts: { default: FluxLayout },
    layoutProps: chatProps,
  },
} satisfies Record<string, Theme>;

export type CaseName = keyof typeof cases;

export const siteOf = (name: CaseName): TestSite => ({
  theme: cases[name],
  plugins: [searchPlugin],
});

export const pages = Object.fromEntries(
  (Object.keys(cases) as CaseName[]).map((name) => [
    name,
    { site: siteOf(name), page: (): Promise<TestPage> => pageAt(PAGE_URL) },
  ]),
);
