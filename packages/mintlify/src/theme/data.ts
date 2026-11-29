import type { MintlifyBanner, MintlifyFooter } from "../docs-json";

/** The shared data route of the banner and the footer, which the components of the theme read. */
export const MINTLIFY_DATA_ROUTE = "/_mintlify.json";

/** The `banner` of `docs.json` or of a language, with its colors in light and dark mode. */
export interface BannerData extends Pick<MintlifyBanner, "content" | "dismissible"> {
  colors: Record<"light" | "dark", { background: string; text: string }>;
}

/** The `footer` of `docs.json` or of a language. */
export type FooterData = Pick<MintlifyFooter, "socials" | "links">;

/** The banner and the footer of a language: its own, or else those of `docs.json`. */
export interface MintlifyParts {
  banner?: BannerData;
  footer?: FooterData;
}

/** The value of the data route: the parts of each language of the site, by its key. */
export type MintlifyData = Record<string, MintlifyParts>;

/** The props of the view `mintlify.404`, the not found page of `errors.404`. */
export interface NotFoundProps {
  title: string;
  description?: string;
  /** Sends the reader to the home page of the language, instead of showing the page. */
  redirect: boolean;
  /** The home page of the language, without the base path. */
  home: string;
}
