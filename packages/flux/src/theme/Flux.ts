import { DocsLayout, type DocsLayoutProps, type DocsSlots } from "../ui/layouts/flux";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  PageLastUpdate,
  type DocsPageProps,
  type DocsPageSlots,
} from "../ui/layouts/flux/page";
import {
  createDocsFamilyLayout,
  type LayoutSlots,
  type PartSlots,
  type ThemeSlotsOf,
} from "vuesho/theme";

// `renderNavigationPanel` of the UI is the part `navigation-panel` of a site.
type Parts = PartSlots<Omit<DocsSlots, "renderNavigationPanel">, "layout"> & {
  "navigation-panel": DocsSlots["renderNavigationPanel"];
} & PartSlots<DocsPageSlots, "page">;

declare module "vuesho/client" {
  /** `navigation-panel` replaces the navigation panel of the flux layout and receives its parts as props. */
  interface ThemeSlots extends ThemeSlotsOf<LayoutSlots, Parts> {}
}

// The return type of `createDocsFamilyLayout()`, which the declarations name by that export of `vuesho/theme`.
type FluxLayout = ReturnType<
  typeof createDocsFamilyLayout<DocsLayoutProps, DocsPageProps, LayoutSlots & Parts>
>;

/** Renders a content page in the flux layout. */
const FluxLayout: FluxLayout = createDocsFamilyLayout<
  DocsLayoutProps,
  DocsPageProps,
  LayoutSlots & Parts
>(
  { DocsLayout, DocsPage, DocsTitle, DocsDescription, DocsBody, PageLastUpdate },
  {
    sidebarSlots: true,
    // The parts that only this layout has.
    parts: {
      "tab-dropdown": ["layout", "tab-dropdown"],
      "navigation-panel": ["layout", "renderNavigationPanel"],
    },
  },
);

export default FluxLayout;
