import { DocsLayout, type DocsLayoutProps, type DocsSlots } from "../../ui/layouts/spacious";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  PageLastUpdate,
  type DocsPageProps,
  type DocsPageSlots,
} from "../../ui/layouts/spacious/page";
import { createDocsFamilyLayout } from "./docs-family";
import type { LayoutSlots, PartSlots, ThemeSlotsOf } from "./layout-slots";

type Parts = PartSlots<DocsSlots, "layout"> & PartSlots<DocsPageSlots, "page">;

// The sidebar of the spacious layout of Fumadocs has no banner or footer, so the layout has no slot for them.
declare module "vuesho/client" {
  interface ThemeSlots extends ThemeSlotsOf<
    Omit<LayoutSlots, "sidebar-banner" | "sidebar-footer">,
    Parts
  > {}
}

/** Renders a content page in the spacious layout. */
export default createDocsFamilyLayout<
  DocsLayoutProps,
  DocsPageProps,
  Omit<LayoutSlots, "sidebar-banner" | "sidebar-footer"> & Parts
>({ DocsLayout, DocsPage, DocsTitle, DocsDescription, DocsBody, PageLastUpdate });
