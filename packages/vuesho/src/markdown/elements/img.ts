import { defineComponent, h } from "vue";
import { FrameworkImage as Image } from "vuesho/internal";
import { cn } from "cn";

/**
 * A Markdown image, rendered as the framework's image with sizes and rounded corners, as `Image` of `mdx.tsx` of
 * Fumadocs UI. The UI port leaves that module out, since `core:markdown` names the Markdown elements.
 * `scripts/check-port.ts --all` checks the classes against that file.
 */
export default defineComponent({
  inheritAttrs: false,
  setup(_, { attrs }) {
    return () =>
      h(Image, {
        sizes: "(max-width: 768px) 100vw, (max-width: 1200px) 70vw, 900px",
        ...attrs,
        class: cn("rounded-lg", attrs.class as string | undefined),
      });
  },
});
