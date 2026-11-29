/**
 * The runtime of the app, which code that Vuesho writes or ships imports by the package's name, so a page has one copy of
 * it: the code that the compiler and the Vite plugin write into a site's modules, and the theme and the UI of
 * `vuesho`, along with the copies of them that `vuesho add` makes, like a copied theme. It changes with those importers
 * in any release. A site's own code uses `vuesho/client`.
 *
 * @module
 */
export { applyPageHotUpdate } from "./page-hot-update";
export { resolveLanguageLink } from "../i18n/locale";
export { useAppState, useImageSizes, useLinks, useUiTexts } from "./composables";
export { FrameworkImage } from "../image/image";
export {
  getSlotComponents,
  resolveReplacingSlot,
  type BuiltInLayoutSlots,
  type ThemeOptions,
} from "./theme";
export { VueshoError } from "../site/error";
export { MdComponent, MdHeading, MdRoot, computeHeadingKey, headingSlugKey } from "./outputs";
export { toTocItems } from "./toc";
export { installVaporInterop } from "./vapor";
export type { SerializedPageTree } from "../site/types";
