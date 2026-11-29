<script setup lang="ts">
import { computed, type PropType } from "vue";
import {
  isAssetBlock,
  type NotionAssetBlock,
  type NotionBlockOfType,
  type NotionBlock,
} from "../blocks";
import { CalloutContainer } from "vuesho/ui/components/callout";
import { cn } from "cn";
import { colorAttribute, getCalloutType, getNotionColorClassName } from "../colors";
import { NotionLinkCard, NotionPageLink } from "../components/link-card";
import {
  NotionAudio,
  NotionEmbed,
  NotionFile,
  NotionImage,
  NotionPdf,
  NotionVideo,
} from "../components/media";
import { NotionMeetingNotes } from "../components/meeting-notes";
import { NotionTable } from "../components/table";
import { hasNotionIcon, NotionIcon, NotionRichText } from "../rich-text";
import { NotionTabs } from "../tabs";
import { useRenderContext } from "./context";
import NotionBlocks from "./NotionBlocks.vue";
import NotionCode from "./NotionCode.vue";
import NotionHeading from "./NotionHeading.vue";
import NotionToggle from "./NotionToggle.vue";

const props = defineProps({ block: { type: Object as PropType<NotionBlock>, required: true } });
const context = useRenderContext();

// `table` and `tab` lay out their own children from the raw blocks.
const children = computed(() =>
  props.block.children && props.block.type !== "table" && props.block.type !== "tab"
    ? props.block.children
    : undefined,
);
const fileUrl = computed(() =>
  isAssetBlock(props.block) ? context.getFileUrl(props.block as NotionAssetBlock) : undefined,
);
const Custom = computed(() => context.components[props.block.type]);

const tocIndent: Record<number, string> = { 1: "", 2: "ps-4", 3: "ps-8", 4: "ps-12" };
const linked = computed(() => {
  const { block } = props;
  if (block.type !== "link_to_page") return;
  const value = block.link_to_page;
  const id =
    value.type === "page_id"
      ? value.page_id
      : value.type === "database_id"
        ? value.database_id
        : value.comment_id;
  return { id, type: value.type === "database_id" ? ("database" as const) : ("page" as const) };
});
// Each child paragraph of a tab block is one tab: its rich text is the label, and its children are the panel.
const panels = computed(() => {
  const out = new Map<string, NotionBlockOfType<"paragraph">>();
  if (props.block.type === "tab") {
    for (const child of props.block.children ?? []) {
      if (child.type === "paragraph") out.set(child.id, child);
    }
  }
  return out;
});
const tabIcon = (id: string) => {
  const icon = panels.value.get(id)?.paragraph.icon;
  return hasNotionIcon(icon) ? icon : undefined;
};
const calloutType = computed(() =>
  props.block.type === "callout" ? getCalloutType(props.block.callout.color) : undefined,
);
// Notion's neutral colors have no matching callout type. The accent tints the default icon as well as the edge, so it
// has to stay legible against the card.
const calloutStyle = computed(() =>
  calloutType.value ? undefined : { "--callout-color": "var(--color-fd-muted-foreground)" },
);

const paragraphClass = (color: Parameters<typeof getNotionColorClassName>[0]) =>
  cn("my-3 text-pretty", getNotionColorClassName(color));
const quoteClass = (color: Parameters<typeof getNotionColorClassName>[0]) =>
  cn(
    "my-4 rounded-lg border border-fd-border bg-fd-muted px-4 py-3 not-italic",
    getNotionColorClassName(color),
  );
const todoClass = (color: Parameters<typeof getNotionColorClassName>[0], checked: boolean) =>
  cn(getNotionColorClassName(color), checked && "text-fd-muted-foreground line-through");
const tocClass = (color: Parameters<typeof getNotionColorClassName>[0]) =>
  cn("my-4 text-sm", getNotionColorClassName(color));
const equationClass = "my-4 overflow-x-auto rounded-lg bg-fd-muted px-4 py-3 text-center font-mono";
const unsupportedClass =
  "my-4 rounded-lg border border-dashed border-fd-border px-4 py-3 text-sm text-fd-muted-foreground";
const toggleTriggerClass = "group inline-flex w-full items-center gap-2 font-medium";
const columnClass = "min-w-0 flex-(--notion-column-ratio) max-sm:[&+&]:mt-4";
</script>

<template>
  <component :is="Custom" v-if="Custom" :block="block" :file-url="fileUrl">
    <NotionBlocks v-if="children" :blocks="children" />
  </component>
  <template v-else-if="block.type === 'paragraph'">
    <p
      :class="paragraphClass(block.paragraph.color)"
      data-notion-block="paragraph"
      :data-notion-color="colorAttribute(block.paragraph.color)"
    >
      <NotionIcon
        v-if="hasNotionIcon(block.paragraph.icon)"
        :icon="block.paragraph.icon"
        :src="fileUrl"
      />
      <NotionRichText :value="block.paragraph.rich_text" />
    </p>
    <div v-if="children?.length" class="ms-5" data-notion-children="">
      <NotionBlocks :blocks="children" />
    </div>
  </template>
  <NotionHeading
    v-else-if="block.type === 'heading_1'"
    :block="block"
    as="h1"
    :value="block.heading_1"
  />
  <NotionHeading
    v-else-if="block.type === 'heading_2'"
    :block="block"
    as="h2"
    :value="block.heading_2"
  />
  <NotionHeading
    v-else-if="block.type === 'heading_3'"
    :block="block"
    as="h3"
    :value="block.heading_3"
  />
  <NotionHeading
    v-else-if="block.type === 'heading_4'"
    :block="block"
    as="h4"
    :value="block.heading_4"
  />
  <li
    v-else-if="block.type === 'bulleted_list_item'"
    :class="getNotionColorClassName(block.bulleted_list_item.color)"
    :data-notion-color="colorAttribute(block.bulleted_list_item.color)"
  >
    <NotionRichText :value="block.bulleted_list_item.rich_text" />
    <NotionBlocks v-if="children" :blocks="children" />
  </li>
  <li
    v-else-if="block.type === 'numbered_list_item'"
    :class="getNotionColorClassName(block.numbered_list_item.color)"
    :data-notion-color="colorAttribute(block.numbered_list_item.color)"
  >
    <NotionRichText :value="block.numbered_list_item.rich_text" />
    <NotionBlocks v-if="children" :blocks="children" />
  </li>
  <blockquote
    v-else-if="block.type === 'quote'"
    :class="quoteClass(block.quote.color)"
    data-notion-block="quote"
    :data-notion-color="colorAttribute(block.quote.color)"
  >
    <NotionRichText :value="block.quote.rich_text" />
    <NotionBlocks v-if="children" :blocks="children" />
  </blockquote>
  <div
    v-else-if="block.type === 'to_do'"
    class="my-2"
    :data-checked="block.to_do.checked ? '' : undefined"
    data-notion-block="to-do"
  >
    <label class="flex items-baseline gap-2.5">
      <input
        :checked="block.to_do.checked"
        class="size-4 accent-fd-primary"
        disabled
        readonly
        type="checkbox"
      />
      <span
        :class="todoClass(block.to_do.color, block.to_do.checked)"
        :data-notion-color="colorAttribute(block.to_do.color)"
      >
        <NotionRichText :value="block.to_do.rich_text" />
      </span>
    </label>
    <div v-if="children?.length" class="ms-5" data-notion-children="">
      <NotionBlocks :blocks="children" />
    </div>
  </div>
  <NotionToggle
    v-else-if="block.type === 'toggle'"
    class="my-3"
    data-notion-block="toggle"
    :trigger-class="toggleTriggerClass"
  >
    <template #trigger>
      <span
        :class="getNotionColorClassName(block.toggle.color)"
        :data-notion-color="colorAttribute(block.toggle.color)"
      >
        <NotionRichText :value="block.toggle.rich_text" />
      </span>
    </template>
    <NotionBlocks v-if="children" :blocks="children" />
  </NotionToggle>
  <NotionToggle
    v-else-if="block.type === 'template'"
    class="my-3"
    data-notion-block="template"
    :trigger-class="toggleTriggerClass"
  >
    <template #trigger><NotionRichText :value="block.template.rich_text" /></template>
    <NotionBlocks v-if="children" :blocks="children" />
  </NotionToggle>
  <CalloutContainer
    v-else-if="block.type === 'callout'"
    data-notion-block="callout"
    :data-notion-color="colorAttribute(block.callout.color)"
    :style="calloutStyle"
    :type="calloutType"
  >
    <template v-if="hasNotionIcon(block.callout.icon)" #icon>
      <NotionIcon :icon="block.callout.icon" :src="fileUrl" />
    </template>
    <NotionRichText :value="block.callout.rich_text" />
    <NotionBlocks v-if="children" :blocks="children" />
  </CalloutContainer>
  <NotionCode v-else-if="block.type === 'code'" :block="block" />
  <div
    v-else-if="block.type === 'equation'"
    :class="equationClass"
    data-notion-block="equation"
    data-notion-equation=""
  >
    {{ block.equation.expression }}
  </div>
  <hr
    v-else-if="block.type === 'divider'"
    class="my-6 border-fd-border"
    data-notion-block="divider"
  />
  <NotionImage v-else-if="block.type === 'image'" :block="block" :file-url="fileUrl" />
  <NotionVideo v-else-if="block.type === 'video'" :block="block" :file-url="fileUrl" />
  <NotionAudio v-else-if="block.type === 'audio'" :block="block" :file-url="fileUrl" />
  <NotionPdf v-else-if="block.type === 'pdf'" :block="block" :file-url="fileUrl" />
  <NotionFile v-else-if="block.type === 'file'" :block="block" :file-url="fileUrl" />
  <NotionEmbed v-else-if="block.type === 'embed'" :block="block" :file-url="fileUrl" />
  <NotionLinkCard
    v-else-if="block.type === 'bookmark'"
    :caption="block.bookmark.caption"
    kind="bookmark"
    :url="block.bookmark.url"
  />
  <NotionLinkCard
    v-else-if="block.type === 'link_preview'"
    kind="link-preview"
    :url="block.link_preview.url"
  />
  <section v-else-if="block.type === 'child_page'" data-notion-block="child-page">
    <NotionPageLink :id="block.id" :label="block.child_page.title" type="page" />
    <div v-if="children?.length" class="ms-5" data-notion-children="">
      <NotionBlocks :blocks="children" />
    </div>
  </section>
  <section v-else-if="block.type === 'child_database'" data-notion-block="child-database">
    <NotionPageLink :id="block.id" :label="block.child_database.title" type="database" />
    <div v-if="children?.length" class="ms-5" data-notion-children="">
      <NotionBlocks :blocks="children" />
    </div>
  </section>
  <NotionPageLink v-else-if="linked" :id="linked.id" label="Open in Notion" :type="linked.type" />
  <div
    v-else-if="block.type === 'column_list'"
    class="flex items-start gap-6 max-sm:block"
    data-notion-block="columns"
  >
    <NotionBlocks v-if="children" :blocks="children" />
  </div>
  <div
    v-else-if="block.type === 'column'"
    :class="columnClass"
    data-notion-block="column"
    :style="{ '--notion-column-ratio': block.column.width_ratio ?? 1 }"
  >
    <NotionBlocks v-if="children" :blocks="children" />
  </div>
  <NotionTable v-else-if="block.type === 'table'" :block="block" />
  <nav
    v-else-if="block.type === 'table_of_contents'"
    aria-label="Table of contents"
    :class="tocClass(block.table_of_contents.color)"
    data-notion-block="table-of-contents"
    :data-notion-color="colorAttribute(block.table_of_contents.color)"
  >
    <ul class="list-none ps-0">
      <li
        v-for="item in context.toc"
        :key="item.url"
        :class="tocIndent[item.depth]"
        :data-depth="item.depth"
      >
        <a class="text-fd-primary underline-offset-4 hover:underline" :href="item.url">{{
          item.title
        }}</a>
      </li>
    </ul>
  </nav>
  <div v-else-if="block.type === 'synced_block'" data-notion-block="synced-block">
    <NotionBlocks v-if="children" :blocks="children" />
  </div>
  <NotionTabs v-else-if="block.type === 'tab'" :id="block.id" :tabs="[...panels.keys()]">
    <template #icon="{ id }">
      <NotionIcon
        v-if="tabIcon(id)"
        :icon="tabIcon(id)!"
        :src="context.getFileUrl(panels.get(id)!)"
      />
    </template>
    <template #label="{ id }">
      <NotionRichText :value="panels.get(id)!.paragraph.rich_text" />
    </template>
    <template #default="{ id }">
      <NotionBlocks v-if="panels.get(id)!.children" :blocks="panels.get(id)!.children!" />
    </template>
  </NotionTabs>
  <NotionMeetingNotes v-else-if="block.type === 'meeting_notes'" :value="block.meeting_notes">
    <NotionBlocks v-if="children" :blocks="children" />
  </NotionMeetingNotes>
  <NotionMeetingNotes v-else-if="block.type === 'transcription'" :value="block.transcription">
    <NotionBlocks v-if="children" :blocks="children" />
  </NotionMeetingNotes>
  <div
    v-else-if="block.type === 'unsupported'"
    :class="unsupportedClass"
    data-notion-block="unsupported"
    role="note"
  >
    Unsupported Notion block: {{ block.unsupported.block_type }}
  </div>
</template>
