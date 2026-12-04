import { defineComponent, h, mergeProps, type AnchorHTMLAttributes } from "vue";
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

    return () => {
      const href = props.href ?? "";
      const safe = sanitizeHref(href);

      if (props.external ?? isExternalHref(href)) {
        // The attributes given to the link win over these, as in the `Link` of Fumadocs.
        return h(
          "a",
          { href: safe, rel: "noreferrer noopener", target: "_blank", ...attrs },
          slots.default?.(),
        );
      }

      // A link to a hash renders a plain anchor without routing, and so does a link without `href`, like an anchor
      // that only marks a place with its `id`.
      const to = href === "" || href.startsWith("#") ? undefined : router.resolve(href);
      if (!to) {
        return h(
          "a",
          { ...attrs, href: props.href === undefined ? undefined : safe },
          slots.default?.(),
        );
      }

      const prefetch = () => {
        if (props.prefetch) router.prefetch(href);
      };

      return h(
        "a",
        mergeProps(attrs, {
          // A relative `href` stays as written, since the browser resolves it to the same URL.
          href: href.startsWith("/") ? to.href : safe,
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
            void router.push(href, { scroll: props.scroll });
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
