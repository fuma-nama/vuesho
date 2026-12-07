/**
 * The runtime of the app for the code that Vuesho writes or ships, and the copies that `vuesho add` makes. It changes
 * in any release: a site's own code uses `vuesho/client`.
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
