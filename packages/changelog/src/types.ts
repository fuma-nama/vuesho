// The data of a changelog, which the server gives and the UI renders in the app, as JSON.

/** An entry of a changelog, like a release. */
export interface ChangelogEntry {
  /** A unique ID, like a release tag or a page URL. */
  id: string;
  /** The title, which the timeline shows as the entry's heading. */
  title: string;
  /** A summary, which the changelog page's search reads. */
  description?: string;
  /** The release date, as an ISO date. */
  date: string;
  /** The released packages, like `vuesho` at `1.0.0`. */
  versions?: { name: string; version: string }[];
  /** The entry's URL, like its page or its GitHub release. */
  url?: string;
  /**
   * The content in Markdown, like the notes of a GitHub release. The timeline renders it with GFM, and HTML as text,
   * unless its `body` slot renders the entry.
   */
  content?: string;
}

export interface ChangelogIndexViewProps {
  /** Newest first, with the entries without a date on top. */
  entries: ChangelogEntry[];
}

/** The views of the changelog, by their names. */
export interface ChangelogViews {
  "changelog.index": ChangelogIndexViewProps;
}
