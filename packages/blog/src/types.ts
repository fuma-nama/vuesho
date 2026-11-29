// The data of the blog, which the plugin gives on the server and the UI renders in the app, as JSON.

export interface BlogAuthor {
  /** The author's display name. */
  name: string;
  /** Their role or job title. */
  title?: string;
  /** A link to their profile or website. */
  url?: string;
  /** Their avatar's URL. */
  image?: string;
}

export interface TagInfo {
  /** The tag as written in the newest post with it. */
  tag: string;
  /** The number of posts with it. */
  count: number;
  /** Its page, unless `paths.tags` is `false`. */
  url?: string;
}

export interface BlogPost {
  url: string;
  title: string;
  description?: string;
  /**
   * When the post was written, as an ISO date, from the `getPageCreatedAt` hook, like the `date` of its frontmatter.
   */
  date?: string;
  /** The URL of its cover image. */
  image?: string;
  authors: BlogAuthor[];
  tags: TagInfo[];
}

export interface BlogIndexViewProps {
  posts: BlogPost[];
  /** The tags page, unless `paths.tags` is `false`. */
  tagsUrl?: string;
}

export interface BlogTagsViewProps {
  /** By their number of posts. */
  tags: TagInfo[];
  /** The index, unless `paths.index` is `false`. */
  indexUrl?: string;
}

export interface BlogTagViewProps {
  tag: TagInfo;
  posts: BlogPost[];
  /** The index, unless `paths.index` is `false`. */
  indexUrl?: string;
}

export interface BlogPostViewProps {
  post: BlogPost;
  /** The post written right after it. */
  newer?: BlogPost;
  /** The post written right before it. */
  older?: BlogPost;
  /** The index, unless `paths.index` is `false`. */
  indexUrl?: string;
}

/** The views of the blog, by their names: the index, the tags page and the page of a tag. */
export interface BlogViews {
  "blog.index": BlogIndexViewProps;
  "blog.tags": BlogTagsViewProps;
  "blog.tag": BlogTagViewProps;
}
