import type { MintlifyBanner, MintlifyFooter } from "../docs-json";

export const MINTLIFY_DATA_ROUTE = "/_mintlify.json";

export interface BannerData extends Pick<MintlifyBanner, "content" | "dismissible"> {
  colors: Record<"light" | "dark", { background: string; text: string }>;
}

export type FooterData = Pick<MintlifyFooter, "socials" | "links">;

export interface MintlifyParts {
  banner?: BannerData;
  footer?: FooterData;
}

export type MintlifyData = Record<string, MintlifyParts>;

export interface NotFoundProps {
  title: string;
  description?: string;
  redirect: boolean;
  home: string;
}
