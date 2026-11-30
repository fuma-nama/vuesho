// The theme of a site that imports only the default theme, which has the slots of its docs layout
// (`test/site/types.test.ts`).
import { defineTheme } from "vuesho/theme";
import defaultTheme from "vuesho/theme/default";

const Comments = { name: "Comments" };

export default defineTheme({
  extends: defaultTheme,
  slots: {
    "page-bottom": Comments,
    "toc-footer": Comments,
    "sidebar-banner": Comments,
    // @ts-expect-error a slot that no layout has
    "page-side": Comments,
  },
});
