// The site of `hydration.test.ts`: the cases of the flux layout, on the data and the parts of the cases of the layouts of
// `vuesho` (`packages/vuesho/test/ui/layouts.ts`). The same module runs on the server (`hydration/server-entry.ts`) and
// in the browser (`hydration.test.ts`).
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

/** The site of a case. */
export const siteOf = (name: CaseName): TestSite => ({
  theme: cases[name],
  plugins: [searchPlugin],
});

/** The pages the server renders: the content page in each case. */
export const pages = Object.fromEntries(
  (Object.keys(cases) as CaseName[]).map((name) => [
    name,
    { site: siteOf(name), page: (): Promise<TestPage> => pageAt(PAGE_URL) },
  ]),
);
