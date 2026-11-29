export interface SortedResult<Content = string> {
  id: string;
  url: string;
  type: "page" | "heading" | "text";
  content: Content;

  /** Breadcrumbs shown in the UI. */
  breadcrumbs?: Content[];

  /** The table of a table row, unique in its page. */
  table?: string;
}
