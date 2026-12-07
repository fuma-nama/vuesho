import { computed, type Ref } from "vue";
import { useBuildError, useDataRoute, useSite } from "vuesho/client";
import { getPostsPath } from "../paths";
import type { BlogPost } from "../types";

/** The posts of `blogPlugin()` in the language of the page, newest first, for a page of your own, like a landing page. */
export function useBlogPosts(): Readonly<Ref<BlogPost[] | undefined>> {
  const { lang } = useSite();
  const posts = useDataRoute<BlogPost[]>(() => getPostsPath(lang.value));
  const fail = useBuildError();

  return computed(() => {
    const pluginMissing = import.meta.env.SSR && posts.value === undefined;
    if (pluginMissing) {
      fail(
        "`useBlogPosts()` reads the posts of `blogPlugin()`: list the plugin in `.plugins()` of `vuesho.config.ts`.",
      );
    }

    return posts.value;
  });
}
