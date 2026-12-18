import { createCache, type AppShape, type Context, type Plugin } from "vuesho/config";
import type { StandardSchemaV1 } from "vuesho/content";
import { packs, type Translations } from "./.translations";
import { getPostsPath } from "./paths";
import type { BlogAuthor, BlogPost, BlogPostViewProps, BlogViews, TagInfo } from "./types";

type Awaitable<T> = T | Promise<T>;

type PostOf<C extends AppShape, S> = Extract<C["page"], { type: S }>;

export interface BlogPluginOptions<
  C extends AppShape = AppShape,
  S extends C["source"] = C["source"],
> {
  /** The source keys that hold the posts. */
  source: S | readonly S[];
  /** The authors, by the IDs that posts list in `authors`. An ID without an author shows as is. */
  authors?: Record<string, BlogAuthor>;
  /** The paths of the index and the tags page, or `false` for none. Each tag's page is under the tags page. */
  paths?: {
    /** @defaultValue "/blog" */
    index?: string | false;
    /** @defaultValue "/blog/tags" */
    tags?: string | false;
  };
  /** A post's tags, or `undefined` to read its `tags`. */
  getTags?: (this: Context<C>, page: PostOf<C, S>) => Awaitable<string[] | undefined>;
  /** A post's author IDs, or `undefined` to read its `authors`. */
  getAuthors?: (this: Context<C>, page: PostOf<C, S>) => Awaitable<string[] | undefined>;
  /** A post's cover image URL, or `undefined` to read its `image`. */
  getImage?: (this: Context<C>, page: PostOf<C, S>) => Awaitable<string | undefined>;
}

type BlogPluginTypes = {
  views: BlogViews;
  pageData: { blog?: BlogPostViewProps };
  frontmatter: {
    /** The tags of the post, each with its page. */
    tags?: string[];
    /** The ids of the authors of the post, from `authors` of `blogPlugin()`. */
    authors?: string[];
    /** The URL of the cover image of the post. */
    image?: string;
  };
  translations: keyof Translations;
};

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function createFrontmatterField<T>(
  key: string,
  check: (value: unknown) => value is T,
  expected: string,
  json: Record<string, unknown>,
) {
  const schema: StandardSchemaV1<unknown, T> = {
    "~standard": {
      version: 1,
      vendor: "@vuesho/blog",
      validate: (value) =>
        check(value) ? { value } : { issues: [{ message: `expected ${expected}` }] },
      jsonSchema: { input: () => json, output: () => json },
    },
  };
  const read = (page: { data: object }) => Reflect.get(page.data, key) as T | undefined;

  return { schema, read };
}

const stringListSchema = { type: "array", items: { type: "string" } };
const tagsField = createFrontmatterField("tags", isStrings, "a list of strings", stringListSchema);
const authorsField = createFrontmatterField(
  "authors",
  isStrings,
  "a list of strings",
  stringListSchema,
);
const imageField = createFrontmatterField(
  "image",
  (value): value is string => typeof value === "string",
  "a string",
  { type: "string" },
);

function toTagSlug(tag: string): string {
  return tag.toLowerCase().replace(/[\s/\\]+/g, "-");
}

function joinPath<S extends string>(path: string, segment: S): `${string}/${S}` {
  return `${path.replace(/\/$/, "")}/${segment}`;
}

/**
 * The posts of the `source` keys, with an index, a tags page and a page per tag in every language. A post renders with
 * the layout `blog.post` of the theme, unless its frontmatter names another one.
 */
export function blogPlugin<
  C extends AppShape = AppShape,
  const S extends C["source"] = C["source"],
>(options: BlogPluginOptions<NoInfer<C>, S>): Plugin<C, BlogPluginTypes> {
  type Post = PostOf<C, S>;
  type PostEntry = { page: Post; date?: Date; tags: Map<string, string> };
  const { paths = {}, authors = {} } = options;
  const indexPath = paths.index ?? "/blog";
  const tagsPath = paths.tags ?? "/blog/tags";
  const source: readonly S[] = Array.isArray(options.source)
    ? options.source
    : [options.source as S];
  const isPost = (page: C["page"]): page is Post => source.includes(page.type as S);

  type Blog = Awaited<ReturnType<typeof readBlog>>;
  const blogs = createCache<Promise<Blog>>();
  const getBlog = (ctx: Context<C>, lang: string): Promise<Blog> => {
    const loader = ctx.getLoader();
    return blogs([loader, lang], () => readBlog(ctx, lang));
  };

  async function readBlog(ctx: Context<C>, lang: string) {
    const pending: Promise<PostEntry>[] = [];
    for (const page of ctx.getPages(lang)) {
      if (!isPost(page)) continue;

      const read = Promise.all([ctx.getPageCreatedAt(page), options.getTags?.call(ctx, page)]);
      pending.push(
        read.then(([date, names]) => {
          const tags = new Map<string, string>();
          for (const name of names ?? tagsField.read(page) ?? []) {
            const slug = toTagSlug(name);
            if (!tags.has(slug)) tags.set(slug, name);
          }
          return { page, date, tags };
        }),
      );
    }

    const now = Date.now();
    const entries = await Promise.all(pending);
    entries.sort((a, b) => (b.date?.getTime() ?? now) - (a.date?.getTime() ?? now));

    const tags = new Map<string, TagInfo>();
    for (const entry of entries) {
      for (const [slug, tag] of entry.tags) {
        const info = tags.get(slug);
        if (info) {
          info.count++;
          continue;
        }

        const url =
          tagsPath === false
            ? undefined
            : ctx.localizePath(lang, joinPath(tagsPath, encodeURIComponent(slug)));
        tags.set(slug, { tag, count: 1, url });
      }
    }

    async function readPost({ page, date, tags: slugs }: PostEntry) {
      const [ids, image] = await Promise.all([
        options.getAuthors?.call(ctx, page),
        options.getImage?.call(ctx, page),
      ]);

      const post: BlogPost = {
        url: page.url,
        title: page.data.title ?? page.url,
        description: page.data.description,
        date: date?.toISOString(),
        image: image ?? imageField.read(page),
        authors: [],
        tags: [],
      };
      for (const id of ids ?? authorsField.read(page) ?? []) {
        post.authors.push(authors[id] ?? { name: id });
      }
      for (const slug of slugs.keys()) post.tags.push(tags.get(slug)!);

      return post;
    }

    const posts = await Promise.all(entries.map(readPost));
    const indexByUrl = new Map<string, number>();
    const postsByTag = new Map<TagInfo, BlogPost[]>();

    for (const [i, post] of posts.entries()) {
      indexByUrl.set(post.url, i);

      for (const tag of post.tags) {
        const tagPosts = postsByTag.get(tag);
        if (tagPosts) tagPosts.push(post);
        else postsByTag.set(tag, [post]);
      }
    }

    return {
      posts,
      indexByUrl,
      postsByTag,
      tags,
      readPost,
      indexUrl: indexPath === false ? undefined : ctx.localizePath(lang, indexPath),
      tagsUrl: tagsPath === false ? undefined : ctx.localizePath(lang, tagsPath),
    };
  }

  return {
    name: "blog",
    theme: "@vuesho/blog/theme",
    stylesheet: "@vuesho/blog/css/blog.css",
    translations: packs,
    frontmatter: {
      tags: tagsField.schema,
      authors: authorsField.schema,
      image: imageField.schema,
    },
    routes({ createView, createDataRoute }) {
      const render = this.getContentRender(source);

      for (const lang of this.languages) {
        const translate = (key: keyof Translations, english: string) =>
          this.translations[lang]?.[key] ?? english;

        createDataRoute({
          path: getPostsPath(lang),
          render,
          load: async () => (await getBlog(this, lang)).posts,
        });

        if (indexPath !== false) {
          createView({
            lang,
            path: indexPath,
            render,
            data: { title: translate("Blog(blog)", "Blog") },
            view: async () => {
              const { posts, tagsUrl } = await getBlog(this, lang);
              return { type: "blog.index", props: { posts, tagsUrl } };
            },
          });
        }

        if (tagsPath === false) continue;

        createView({
          lang,
          path: tagsPath,
          render,
          data: { title: translate("All Tags(blog tags page)", "All Tags") },
          view: async () => {
            const { tags, indexUrl } = await getBlog(this, lang);
            const sorted = [...tags.values()].sort((a, b) => b.count - a.count);
            return { type: "blog.tags", props: { tags: sorted, indexUrl } };
          },
        });

        createView({
          lang,
          path: joinPath(tagsPath, "[tag]"),
          render,
          staticParams:
            render === "static"
              ? async () => [...(await getBlog(this, lang)).tags.keys()].map((tag) => ({ tag }))
              : undefined,
          data: async ({ params }) => {
            const tag = (await getBlog(this, lang)).tags.get(params.tag);
            if (!tag) return;

            const title = translate('Tag "{tag}"(blog tag page)', 'Tag "{tag}"');
            return { title: title.replace("{tag}", tag.tag) };
          },
          view: async ({ params }) => {
            const { tags, postsByTag, indexUrl } = await getBlog(this, lang);
            const tag = tags.get(params.tag);
            if (!tag) return;

            return { type: "blog.tag", props: { tag, posts: postsByTag.get(tag) ?? [], indexUrl } };
          },
        });
      }
    },
    async transformPage(data, { page, lang }) {
      if (!page || !isPost(page)) return;

      const { posts, indexByUrl, readPost, indexUrl } = await getBlog(this, lang);
      const index = indexByUrl.get(page.url) ?? -1;
      const post = index === -1 ? await readPost({ page, tags: new Map() }) : posts[index]!;

      return {
        ...(data.layout === undefined && { layout: "blog.post" }),
        blog: {
          post,
          newer: index > 0 ? posts[index - 1] : undefined,
          older: index === -1 ? undefined : posts[index + 1],
          indexUrl,
        },
      };
    },
  };
}
