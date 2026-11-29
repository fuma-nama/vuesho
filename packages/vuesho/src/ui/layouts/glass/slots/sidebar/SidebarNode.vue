<script setup lang="ts">
import type * as PageTree from "vuesho/page-tree";
import { RenderNode } from "../../../shared";
import SidebarFolder from "./SidebarFolder.vue";
import SidebarItem from "./SidebarItem.vue";

/** Renders a node of the page tree, as `renderNode` of the source does. */
defineProps<{ node: PageTree.Node }>();
</script>

<template>
  <SidebarItem v-if="node.type === 'page'" :item="node" />
  <SidebarFolder v-else-if="node.type === 'folder'" :folder="node">
    <SidebarNode v-for="(child, i) in node.children" :key="i" :node="child" />
  </SidebarFolder>
  <p
    v-else
    class="mt-4 w-full px-2.5 py-1.5 font-medium inline-flex items-center gap-2 [&_svg]:size-4 empty:hidden first:mt-0"
  >
    <RenderNode :node="node.icon" /><RenderNode :node="node.name" />
  </p>
</template>
