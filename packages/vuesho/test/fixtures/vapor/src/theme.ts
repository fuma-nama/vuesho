import { defineTheme } from "vuesho/theme";
import defaultTheme from "vuesho/theme/default";
import type app from "../vuesho.config";
import VaporBanner from "./VaporBanner.vue";
import VaporNavTitle from "./VaporNavTitle.vue";

export default defineTheme<typeof app>({
  extends: defaultTheme,
  slots: { "layout-top": VaporBanner, "nav-title": VaporNavTitle },
  enhanceApp({ router }) {
    if (import.meta.env.SSR) return;
    // The test waits for the path of the page on screen, which is set once the app shows it.
    router.afterEach((to) => {
      document.documentElement.dataset.shown = to.path;
    });
  },
});
