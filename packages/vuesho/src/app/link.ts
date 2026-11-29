import { computed, defineComponent, h, mergeProps, type AnchorHTMLAttributes } from "vue";
import { isExternalHref, sanitizeHref } from "../routes/paths";
import { useAppRouter } from "./composables";

/** The props of `Link`, besides the attributes of an `<a>`. */
export interface LinkProps {
  /** A site path without the base path, a path relative to the page (`../api`), a hash, or a URL. */
  href?: string;
  /** Whether the URL points to another site and opens in a new tab. By default, URLs with a scheme or `//` do. */
  external?: boolean;
  /** Whether the page loads when the reader points at the link. @defaultValue true */
  prefetch?: boolean;
  /**
   * `true` scrolls to the URL's hash, or to the top, once the page shows, and `false` keeps the scroll position. By
   * default, the page scrolls when the path or hash changes, but not when only the query changes.
   */
  scroll?: boolean;
}

/**
 * A link of the site. A link to a page navigates on the client, and the page loads when the reader points at the link
 * (hover, focus, touch) unless `prefetch` is `false`. A hash renders a plain anchor, so `:target` applies. A URL of
 * another site opens in a new tab, unless `external` is `false`.
 */
export const Link = /* @__PURE__ */ defineComponent(
  (props: LinkProps & AnchorHTMLAttributes, { slots, attrs }) => {
    const router = useAppRouter();
    const external = computed(() => props.external ?? isExternalHref(props.href ?? ""));

    // A link to another site or to a hash renders a plain anchor, without a route.
    const target = computed(() => {
      const to = props.href ?? "";
      if (external.value || to === "" || to.startsWith("#")) return undefined;
      return router.resolve(to);
    });

    const prefetch = () => {
      if (props.prefetch && target.value) return router.prefetch(props.href ?? "");
    };

    return () => {
      const safe = sanitizeHref(props.href ?? "");

      if (external.value) {
        // The attributes given to the link win over these, as in the `Link` of Fumadocs.
        return h(
          "a",
          { href: safe, rel: "noreferrer noopener", target: "_blank", ...attrs },
          slots.default?.(),
        );
      }

      const to = target.value;

      // Without `href`, the anchor has none, like one that only marks a place with its `id`.
      if (!to) {
        const own = props.href === undefined ? undefined : safe;
        return h("a", { ...attrs, href: own }, slots.default?.());
      }

      return h(
        "a",
        mergeProps(attrs, {
          // A relative `href` stays as written, since the browser resolves it to the same URL.
          href: (props.href ?? "").startsWith("/") ? to.href : safe,
          "aria-current": to.path === router.currentRoute.value.path ? "page" : undefined,
          onMouseenter: prefetch,
          onFocus: prefetch,
          onTouchstart: prefetch,
          onClick(event: MouseEvent) {
            // Only a plain click navigates in the app: the browser handles a click with a modifier, a download and
            // another target.
            if (event.defaultPrevented || event.button !== 0) return;
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

            const anchor = event.currentTarget as HTMLAnchorElement;
            if (anchor.hasAttribute("download")) return;
            if (anchor.target && anchor.target !== "_self") return;

            event.preventDefault();
            void router.push(props.href ?? "", { scroll: props.scroll });
          },
        }),
        slots.default?.(),
      );
    };
  },
  {
    name: "Link",
    inheritAttrs: false,
    props: {
      href: String,
      external: { type: Boolean, default: undefined },
      prefetch: { type: Boolean, default: true },
      scroll: { type: Boolean, default: undefined },
    },
  },
);
