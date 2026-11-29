import { DocsLayout, type DocsLayoutProps, type DocsSlots } from "../../ui/layouts/notebook";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  PageLastUpdate,
  type DocsPageProps,
  type DocsPageSlots,
} from "../../ui/layouts/notebook/page";
import { createDocsFamilyLayout } from "./docs-family";
import type { LayoutSlots, PartSlots, ThemeSlotsOf } from "./layout-slots";

type Parts = PartSlots<DocsSlots, "layout"> & PartSlots<DocsPageSlots, "page">;

declare module "vuesho/client" {
  interface ThemeSlots extends ThemeSlotsOf<LayoutSlots, Parts> {}
}

/** Renders a content page in the notebook layout. */
export default createDocsFamilyLayout<DocsLayoutProps, DocsPageProps, LayoutSlots & Parts>(
  { DocsLayout, DocsPage, DocsTitle, DocsDescription, DocsBody, PageLastUpdate },
  { sidebarSlots: true },
);
