import { expectTypeOf, test } from "vitest";
import { defineComponent, h, type PropType } from "vue";
import type { PageOf, PluginTheme } from "vuesho/client";
import { createSite } from "vuesho/config";
import type { HighlightedCode } from "vuesho/highlight";
import { defineTheme } from "vuesho/theme";
import {
  createNotion,
  notionPlugin,
  type NotionBodyProps,
  type NotionPluginTypes,
} from "@vuesho/notion";
import type { NotionBlock } from "@vuesho/notion/ui";
import notionTheme, { NotionBody } from "@vuesho/notion/theme";

// These are the types a site reads, from the declarations of the build.

test("the plugin of Notion brings a theme with its body, which a site's theme can replace", () => {
  const notion = createNotion({ client: {} as never, dataSourceId: "id" });
  const site = createSite({
    notion: notion.source({ data: (page) => ({ edited: page.last_edited_time }) }),
  })
    .plugins(notionPlugin())
    .config({});
  expectTypeOf<PageOf<typeof site, "notion">["data"]["edited"]>().toEqualTypeOf<string>();
  // The browser doesn't receive the Notion page.
  expectTypeOf<Extract<keyof PageOf<typeof site, "notion">["data"], symbol>>().toBeNever();

  // The site's own body, which renders the renderer with its options.
  const OwnNotion = defineComponent({
    props: {
      blocks: { type: Array as PropType<NotionBlock[]>, required: true },
      code: { type: Object as PropType<Record<string, HighlightedCode>>, required: true },
      pages: { type: Object as PropType<NotionBodyProps["pages"]>, required: true },
      dates: { type: Object as PropType<Record<string, string>> },
    },
    setup: (props) => () => h(NotionBody, { ...props, components: {} }),
  });
  defineTheme<typeof site>({ bodies: { notion: OwnNotion } });
  // @ts-expect-error: a body the site's plugins don't declare
  defineTheme<typeof site>({ bodies: { other: OwnNotion } });
  void (notionTheme satisfies PluginTheme<NotionPluginTypes>);
  // @ts-expect-error: the theme of the plugin can't leave out the body its pages have
  const dropped: PluginTheme<NotionPluginTypes> = {};
  void dropped;
});
