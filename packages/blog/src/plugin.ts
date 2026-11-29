import { createCache, type AppShape, type Context, type Plugin } from "vuesho/config";
import type { StandardSchemaV1 } from "vuesho/content";
import type { Translations } from "./.translations";
import packs from "./.translations/packs.json";
import { getPostsPath } from "./paths";
import type { BlogAuthor, BlogPost, BlogPostViewProps, BlogViews, TagInfo } from "./types";

type Awaitable<T> = T | Promise<T>;

/** A page of one of the source keys `S`, a post. */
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

/**
 * Declares the views of the index and of the pages of tags, the page data of a post, the fields of the frontmatter of
 * posts, and the keys of the texts of the UI, which `ui.translations` of the site translates.
 */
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

/**
 * A field of the frontmatter of posts: its schema, which the site validates in the pages of every source, and `read()`,
 * which gives it from the data of a post.
 */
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

/**
 * The param of the page of a tag: lowercase, with whitespace and slashes replaced by `-`, since a param of a path is one
 * segment. Its URL encodes the rest, like the `#` of `C#`.
 */
function toTagSlug(tag: string): string {
  return tag.toLowerCase().replace(/[\s/\\]+/g, "-");
}

/** `segment` under `path`, like the page of a tag under the tags page. */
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
  /** A post with what it is sorted and tagged by, before it is resolved. */
  type PostEntry = { page: Post; date?: Date; tags: string[] };
  const { paths = {}, authors = {} } = options;
  const indexPath = paths.index ?? "/blog";
  const tagsPath = paths.tags ?? "/blog/tags";
  const source: readonly S[] = Array.isArray(options.source)
    ? options.source
    : [options.source as S];
  const isPost = (page: C["page"]): page is Post => source.includes(page.type as S);

  type Blog = Awaited<ReturnType<typeof readBlog>>;
  // A change of the content gives a new loader, and every hook of a request reads the blog of its loader.
  const blogs = createCache<Promise<Blog>>();
  const getBlog = (ctx: Context<C>, lang: string): Promise<Blog> =>
    blogs([ctx.getLoader(), lang], () => readBlog(ctx, lang));

  /** The blog of `lang`: its posts newest first, with posts without a date on top, and their tags. */
  async function readBlog(ctx: Context<C>, lang: string) {
    const pending: Promise<PostEntry>[] = [];
    for (const page of ctx.getPages(lang)) {
      if (!isPost(page)) continue;

      const read = Promise.all([ctx.getPageCreatedAt(page), options.getTags?.call(ctx, page)]);
      pending.push(
        read.then(([date, tags]) => ({ page, date, tags: tags ?? tagsField.read(page) ?? [] })),
      );
    }

    const now = Date.now();
    const entries = await Promise.all(pending);
    entries.sort((a, b) => (b.date?.getTime() ?? now) - (a.date?.getTime() ?? now));

    const tags = new Map<string, TagInfo>();
    for (const entry of entries) {
      for (const tag of entry.tags) {
        const slug = toTagSlug(tag);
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

    /** The post of an entry, with its authors, its tags and its cover. */
    async function readPost({ page, date, tags: names }: PostEntry) {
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
      for (const slug of new Set(names.map(toTagSlug))) post.tags.push(tags.get(slug)!);

      return post;
    }

    const posts = await Promise.all(entries.map(readPost));
    // The place of each post by its URL, and the posts of each tag, in the order of the posts.
    const places = new Map<string, number>();
    const tagged = new Map<TagInfo, BlogPost[]>();

    for (const [i, post] of posts.entries()) {
      places.set(post.url, i);

      for (const tag of post.tags) {
        const own = tagged.get(tag);
        if (own) own.push(post);
        else tagged.set(tag, [post]);
      }
    }

    return {
      posts,
      places,
      tagged,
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
          // A dynamic source can gain a tag at any time, so its pages of tags render on demand at any path.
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
            const { tags, tagged, indexUrl } = await getBlog(this, lang);
            const tag = tags.get(params.tag);
            if (!tag) return;

            return { type: "blog.tag", props: { tag, posts: tagged.get(tag) ?? [], indexUrl } };
          },
        });
      }
    },
    async transformPage(data, { page, lang }) {
      if (!page || !isPost(page)) return;

      const { posts, places, readPost, indexUrl } = await getBlog(this, lang);
      const index = places.get(page.url) ?? -1;
      const post = index === -1 ? await readPost({ page, tags: [] }) : posts[index]!;

      return {
        // A field that `transformPage` gives as `undefined` is unset, so only a post without a layout gets one.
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
