// A local fake of the Notion API, with responses in the shapes of `@notionhq/client`. Its data source has two pages,
// whose blocks cover what the renderer draws.
import type {
  BlockObjectResponse,
  Client,
  PageObjectResponse,
  RichTextItemResponse,
} from "@notionhq/client";

export const dataSourceId = "33333333-3333-4333-8333-333333333333";
export const introId = "22222222-2222-4222-8222-222222222222";
export const installId = "55555555-5555-4555-8555-555555555555";
export const imageId = "66666666-6666-4666-8666-666666666666";

export function richText(
  text: string,
  annotations: Partial<RichTextItemResponse["annotations"]> = {},
  href: string | null = null,
): RichTextItemResponse {
  return {
    type: "text",
    text: { content: text, link: href ? { url: href } : null },
    plain_text: text,
    href,
    annotations: {
      bold: false,
      italic: false,
      strikethrough: false,
      underline: false,
      code: false,
      color: "default",
      ...annotations,
    },
  };
}

export function page(
  id: string,
  title: string,
  slug: string,
  overrides: Partial<PageObjectResponse> = {},
): PageObjectResponse {
  return {
    object: "page",
    id,
    created_time: "2026-07-01T00:00:00.000Z",
    last_edited_time: "2026-07-02T00:00:00.000Z",
    in_trash: false,
    url: `https://www.notion.so/${id.replaceAll("-", "")}`,
    parent: {
      type: "data_source_id",
      data_source_id: dataSourceId,
      database_id: "44444444-4444-4444-8444-444444444444",
    },
    properties: {
      Name: { id: "title", type: "title", title: [richText(title)] },
      Slug: { id: "slug", type: "rich_text", rich_text: [richText(slug)] },
      Description: {
        id: "description",
        type: "rich_text",
        rich_text: [richText(`About ${title}`)],
      },
    },
    icon: { type: "emoji", emoji: "📘" },
    cover: null,
    ...overrides,
  } as PageObjectResponse;
}

let count = 0;
export function block(value: { type: string; id?: string } & Record<string, unknown>) {
  const id = value.id ?? `77777777-7777-4777-8777-${String(++count).padStart(12, "0")}`;
  return {
    object: "block",
    created_time: "2026-07-01T00:00:00.000Z",
    created_by: { object: "user", id: "user" },
    last_edited_time: "2026-07-01T00:00:00.000Z",
    last_edited_by: { object: "user", id: "user" },
    has_children: false,
    in_trash: false,
    archived: false,
    parent: { type: "page_id", page_id: introId },
    ...value,
    id,
  } as unknown as BlockObjectResponse;
}

const paragraph = (rich_text: RichTextItemResponse[]) =>
  block({ type: "paragraph", paragraph: { rich_text, color: "default", icon: null } });

/** The blocks of a page are keyed by the ID of the page, and the children of a block by the ID of the block. */
export function introBlocks(): Record<string, BlockObjectResponse[]> {
  count = 0;
  const toggle = block({
    type: "toggle",
    has_children: true,
    toggle: { rich_text: [richText("More")], color: "default" },
  });
  const tabs = block({ type: "tab", has_children: true, tab: {} });
  const tabOne = block({
    type: "paragraph",
    has_children: true,
    paragraph: { rich_text: [richText("npm")], color: "default", icon: null },
  });
  const table = block({
    type: "table",
    has_children: true,
    table: { table_width: 2, has_column_header: true, has_row_header: false },
  });
  return {
    [introId]: [
      block({ type: "table_of_contents", table_of_contents: { color: "default" } }),
      block({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        type: "heading_2",
        heading_2: { rich_text: [richText("Overview")], color: "default", is_toggleable: false },
      }),
      paragraph([
        richText("Read "),
        richText("the install guide", {}, `/Install-${installId.replaceAll("-", "")}`),
        richText(", "),
        richText("Vue", { bold: true }, "https://vuejs.org"),
        richText(" and "),
        richText("code", { code: true }),
        richText(" in "),
        richText("blue", { color: "blue_background" }),
        richText("."),
      ]),
      block({
        type: "bulleted_list_item",
        bulleted_list_item: { rich_text: [richText("First")], color: "default" },
      }),
      block({
        type: "bulleted_list_item",
        bulleted_list_item: { rich_text: [richText("Second")], color: "default" },
      }),
      block({
        type: "numbered_list_item",
        numbered_list_item: { rich_text: [richText("One")], color: "default" },
      }),
      block({
        type: "to_do",
        to_do: { rich_text: [richText("Done")], checked: true, color: "default" },
      }),
      block({ type: "quote", quote: { rich_text: [richText("Quoted")], color: "default" } }),
      block({
        type: "callout",
        callout: {
          rich_text: [richText("Careful")],
          color: "yellow_background",
          icon: { type: "emoji", emoji: "⚠️" },
        },
      }),
      toggle,
      block({
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        type: "heading_3",
        heading_3: { rich_text: [richText("Details")], color: "default", is_toggleable: false },
      }),
      block({
        type: "code",
        code: {
          rich_text: [richText("const answer: number = 42;")],
          caption: [richText("answer.ts")],
          language: "typescript",
        },
      }),
      block({
        id: imageId,
        type: "image",
        image: {
          type: "file",
          file: {
            url: "https://prod-files-secure.s3.us-west-2.amazonaws.com/space/image.png?X-Amz-Signature=abc",
            expiry_time: "2099-01-01T00:00:00.000Z",
          },
          caption: [richText("A diagram")],
        },
      }),
      table,
      block({ type: "divider", divider: {} }),
      block({ type: "equation", equation: { expression: "e = mc^2" } }),
      tabs,
      block({ type: "bookmark", bookmark: { url: "https://vuejs.org/guide", caption: [] } }),
      block({ type: "link_to_page", link_to_page: { type: "page_id", page_id: installId } }),
      block({
        type: "meeting_notes",
        meeting_notes: {
          title: [richText("Weekly sync")],
          status: "notes_ready",
          children: {},
          calendar_event: {
            start_time: "2026-07-01T09:00:00.000Z",
            end_time: "2026-07-01T10:00:00.000Z",
          },
        },
      }),
    ],
    [toggle.id]: [paragraph([richText("Hidden text")])],
    [tabs.id]: [tabOne],
    [tabOne.id]: [paragraph([richText("npm i vuesho")])],
    [table.id]: [
      block({ type: "table_row", table_row: { cells: [[richText("Name")], [richText("Value")]] } }),
      block({ type: "table_row", table_row: { cells: [[richText("Mode")], [richText("Fast")]] } }),
    ],
  };
}

export interface FakeNotion {
  client: Client;
  pages: PageObjectResponse[];
  blocks: Record<string, BlockObjectResponse[]>;
  calls: { query: number; list: number; retrieve: number };
}

/** A Notion client that answers from `pages` and `blocks`, which a test can change. */
export function fakeNotion(): FakeNotion {
  const fake: FakeNotion = {
    pages: [page(introId, "Introduction", "intro"), page(installId, "Install", "guide/install")],
    blocks: { ...introBlocks(), [installId]: [paragraph([richText("Install it.")])] },
    calls: { query: 0, list: 0, retrieve: 0 },
    client: undefined!,
  };
  const list = <T>(results: T[]) => ({
    object: "list",
    results,
    has_more: false,
    next_cursor: null,
  });
  fake.client = {
    dataSources: {
      query: async () => {
        fake.calls.query++;
        return list(fake.pages);
      },
    },
    blocks: {
      children: {
        list: async ({ block_id }: { block_id: string }) => {
          fake.calls.list++;
          return list(fake.blocks[block_id] ?? []);
        },
      },
      retrieve: async ({ block_id }: { block_id: string }) => {
        fake.calls.retrieve++;
        const found = Object.values(fake.blocks)
          .flat()
          .find((each) => each.id === block_id);
        if (!found) throw Object.assign(new Error("not found"), { code: "object_not_found" });
        return found;
      },
    },
  } as unknown as Client;
  return fake;
}
