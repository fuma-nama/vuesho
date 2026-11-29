import type { ImgHTMLAttributes } from "vue";
import type { UncontrolledProps } from "./zoom";

export { default as ImageZoom } from "./ImageZoom.vue";
/** Shows the zoomable images inside it in one viewer. */
export { default as Lightbox } from "./Lightbox.vue";

/** The props of the image, as `Image` of the source's framework takes them. */
interface ImageProps extends /* @vue-ignore */ ImgHTMLAttributes {
  src?: string;
  alt?: string;
  /** Whether the image loads with priority. */
  priority?: boolean;
}

/**
 * Other attributes (like `title`) go to the image. The default slot replaces the image.
 */
export interface ImageZoomProps extends ImageProps {
  /** Props of the image when it is zoomed in. */
  zoomInProps?: ImgHTMLAttributes;

  /** Props for the `Zoom` of `react-medium-image-zoom`. They are unused inside `<Lightbox />`. */
  rmiz?: UncontrolledProps;

  /**
   * The caption in `<Lightbox />`. The slot `caption` takes other content.
   *
   * @defaultValue `title`
   */
  caption?: string;
}
