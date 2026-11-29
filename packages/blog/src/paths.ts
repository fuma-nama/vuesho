/** The data route of the posts of a language, which `blogPlugin()` serves and `useBlogPosts()` reads. */
export const getPostsPath = (lang: string) => `/_blog/posts/${lang}.json`;
