import { expectTypeOf, test } from "vitest";
import { h, type Ref } from "vue";
import type { PageOf, PluginTheme } from "vuesho/client";
import { createSite, type PageData } from "vuesho/config";
import { defineTheme } from "vuesho/theme";
import { blogPlugin, type BlogPost } from "@vuesho/blog";
import { BlogIndexView, BlogPostView } from "@vuesho/blog/ui";
import blogTheme, { useBlogPosts } from "@vuesho/blog/theme";

// These are the types a site reads, from the declarations of the build.

// The pages have the `layout` of the built-in schema of a collection.
const page = (path: string) => ({
  type: "page" as const,
  path,
  data: { title: path } as { title: string; layout?: string },
});

test("the plugin types the page data of a post, the fields of its frontmatter, the views and the texts", () => {
  const site = createSite({ docs: { files: [page("index.md")] }, blog: { files: [page("a.md")] } })
    .plugins(
      blogPlugin({
        source: "blog",
        authors: { fuma: { name: "Fuma Nama", image: "/fuma.png" } },
        paths: { tags: false },
        getTags(post) {
          expectTypeOf(post.type).toEqualTypeOf<"blog">();
          return post.data.title ? [post.data.title] : undefined;
        },
      }),
    )
    .config({ ui: { translations: { "Blog(blog)": "Posts" } } });
  expectTypeOf<PageOf<typeof site, "blog">["pageData"]["blog"]>().toMatchTypeOf<
    { post: { url: string; date?: string }; indexUrl?: string } | undefined
  >();
  expectTypeOf<PageOf<typeof site, "blog">["data"]["tags"]>().toEqualTypeOf<string[] | undefined>();
  expectTypeOf<PageOf<typeof site, "blog.index">["props"]["posts"]>().toMatchTypeOf<
    { url: string; title: string }[]
  >();
  void (blogTheme satisfies PluginTheme);
  // The theme of the site replaces the layout of the posts and the components of the views.
  defineTheme<typeof site>({
    layouts: { "blog.post": () => import("./types.test") as never },
    views: {
      "blog.tags": (props: { page: PageOf<typeof site, "blog.tags"> }) => h("p", props.page.url),
    },
  });

  // @ts-expect-error: a source key the site doesn't have
  createSite({ blog: { files: [page("a.md")] } }).plugins(blogPlugin({ source: "news" }));
  // @ts-expect-error: only the pages of a site with the plugin have it
  void ({} as PageData).blog;
  const without = createSite({ files: [page("index.md")] });
  // @ts-expect-error: the keys of the texts are the plugin's, which a site without it doesn't have
  without.config({ ui: { translations: { "Blog(blog)": "Posts" } } });
});

test("`useBlogPosts()` gives the posts, from the theme module of the plugin", () => {
  expectTypeOf(useBlogPosts).returns.toEqualTypeOf<Readonly<Ref<BlogPost[] | undefined>>>();
});

test("the views take the data of the plugin", () => {
  h(BlogIndexView, {
    posts: [{ url: "/blog/a", title: "A", authors: [], tags: [] }],
    tagsUrl: "/blog/tags",
  });
  // @ts-expect-error: a post has a URL
  h(BlogIndexView, { posts: [{ title: "A", authors: [], tags: [] }] });
  h(BlogPostView, { post: { url: "/blog/a", title: "A", authors: [], tags: [] }, toc: [] });
});
