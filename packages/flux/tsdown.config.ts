import { packageBuild, uiModules } from "../../scripts/package.ts";

export const entries = {};
export const sources = {
  "./layout": "./src/theme/Flux.ts",
  ...uiModules(import.meta.dirname, [
    "layouts/flux",
    "layouts/flux/page",
    "layouts/flux/page/slots/breadcrumb",
    "layouts/flux/page/slots/container",
    "layouts/flux/page/slots/footer",
    "layouts/flux/page/slots/toc",
    "layouts/flux/slots/container",
    "layouts/flux/slots/sidebar",
    "layouts/flux/slots/tab-dropdown",
  ]),
};

// It bundles nothing: the layout imports `motion-v`, its dependency, and the UI of `vuesho` by its entries.
export default packageBuild({
  entries,
  sources,
});
