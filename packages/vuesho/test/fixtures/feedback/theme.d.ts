import type { PluginTheme } from "vuesho/client";

declare module "vuesho/config" {
  interface PageData {
    /** Where the feedback form of the page posts. */
    feedback?: { action: string };
  }
}

declare const theme: PluginTheme;
export default theme;
