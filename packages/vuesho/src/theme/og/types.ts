import type { PageData } from "vuesho/client";

/** The props of the Open Graph image template, which a theme gives as `bodies["og-image"]`. */
export interface OGImageProps {
  /** The title to draw: `ogImage.title`, or the page's title. */
  title?: string;
  /** The description to draw: `ogImage.description`, or the page's description. */
  description?: string;
  /** The page the image is for, with its URL (without the base path) and its page data. */
  page: { url: string; pageData: PageData };
  /** The site in the page's language, with its name, description, language tag and text direction. */
  site: { name?: string; description?: string; lang: string; dir: "ltr" | "rtl" };
}
