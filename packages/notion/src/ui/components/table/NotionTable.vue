<script setup lang="ts">
import { computed, type PropType } from "vue";
import type { NotionBlockOfType } from "../../blocks";
import { cn } from "cn";
import { NotionRichText } from "../../rich-text";

const props = defineProps({
  block: { type: Object as PropType<NotionBlockOfType<"table">>, required: true },
});
const cell = "min-w-32 border border-fd-border px-3 py-2 text-start align-top";
const headerCell = cn(cell, "bg-fd-muted font-semibold");
const rowHeaderCell = cn(cell, "font-semibold");
const rows = computed(() =>
  props.block.children?.filter(
    (child): child is NotionBlockOfType<"table_row"> => child.type === "table_row",
  ),
);
const header = computed(() => (props.block.table.has_column_header ? rows.value?.[0] : undefined));
const body = computed(() => (header.value ? rows.value!.slice(1) : rows.value) ?? []);
</script>

<template>
  <div
    v-if="rows && rows.length > 0"
    class="my-5 max-w-full overflow-x-auto"
    data-notion-table-scroll=""
  >
    <table class="w-full border-collapse text-sm" data-notion-block="table">
      <thead v-if="header">
        <tr>
          <th
            v-for="(cells, index) in header.table_row.cells"
            :key="index"
            :class="headerCell"
            scope="col"
          >
            <NotionRichText :value="cells" />
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in body" :key="row.id">
          <template v-for="(cells, index) in row.table_row.cells" :key="index">
            <th v-if="block.table.has_row_header && index === 0" :class="rowHeaderCell" scope="row">
              <NotionRichText :value="cells" />
            </th>
            <td v-else :class="cell">
              <NotionRichText :value="cells" />
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>
