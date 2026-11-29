import { inject, type InjectionKey } from "vue";
import { toNotionId, type NotionPageLinks } from "@vuesho/notion/internal";

/** The pages of the site that the blocks of a body link to, by their Notion ID without dashes. */
export const PagesKey: InjectionKey<() => NotionPageLinks> = Symbol.for("vuesho-notion-pages");

/** The dates of the meeting notes of a body as the server formatted them, by their ISO date. */
export const DatesKey: InjectionKey<() => Record<string, string>> =
  Symbol.for("vuesho-notion-dates");

export function useSitePage(): (id: string) => NotionPageLinks[string] | undefined {
  const pages = inject(PagesKey, (): NotionPageLinks => ({}));
  return (id) => pages()[toNotionId(id)];
}

/** Gives the text of a date as the server formatted it, or the date as it is. */
export function useDate(): (date: string) => string {
  const dates = inject(DatesKey, (): Record<string, string> => ({}));
  return (date) => dates()[date] ?? date;
}
