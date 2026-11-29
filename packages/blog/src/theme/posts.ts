import { computed, type Ref } from "vue";
import { useBuildError, useDataRoute, useSite } from "vuesho/client";
import { getPostsPath } from "../paths";
import type { BlogPost } from "../types";

/**
 * The posts of `blogPlugin()` in the language of the page, newest first, as the index of the blog lists them, for a page
 * of your own, like a landing page. The server reads them while it renders the page, which the browser receives with
 * them.
 */
export function useBlogPosts(): Readonly<Ref<BlogPost[] | undefined>> {
  const { lang } = useSite();
  const posts = useDataRoute<BlogPost[]>(() => getPostsPath(lang.value));
  const fail = useBuildError();

  // The server reads the data before it renders, and the route of the posts always has a value with the plugin, so a
  // render without them is a site without the plugin.
  return computed(() => {
    if (import.meta.env.SSR && posts.value === undefined) {
      fail(
        "`useBlogPosts()` reads the posts of `blogPlugin()`: list the plugin in `.plugins()` of `vuesho.config.ts`.",
      );
    }

    return posts.value;
  });
}
