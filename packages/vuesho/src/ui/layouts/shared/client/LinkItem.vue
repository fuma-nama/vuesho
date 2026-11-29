<script setup lang="ts">
import { computed, toRef, type AnchorHTMLAttributes } from "vue";
import { Link, useRoute } from "vuesho/client";
import { isLinkItemActive, type LinkItemType } from "../index";

const props = defineProps<
  { item: Extract<LinkItemType, { url: string }> } & /* @vue-ignore */ Omit<
    AnchorHTMLAttributes,
    "href"
  >
>();
const route = useRoute();
const pathname = toRef(() => route.path);
const active = computed(() => isLinkItemActive(props.item, pathname.value));
</script>

<template>
  <Link :href="item.url" :external="item.external" :data-active="active">
    <slot />
  </Link>
</template>
