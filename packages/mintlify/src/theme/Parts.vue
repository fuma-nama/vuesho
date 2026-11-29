<script setup lang="ts">
import { computed } from "vue";
import { useDataRoute, useSite } from "vuesho/client";
import MintlifyBanner from "./Banner.vue";
import { MINTLIFY_DATA_ROUTE, type MintlifyData } from "./data";
import MintlifyFooter from "./Footer.vue";

/** The banner or the footer of the language of the page, which follows a switch of the language. */
const props = defineProps<{ part: "banner" | "footer" }>();

const data = useDataRoute<MintlifyData>(MINTLIFY_DATA_ROUTE);
const { lang } = useSite();
const parts = computed(() => data.value?.[lang.value]);
</script>

<template>
  <MintlifyBanner v-if="props.part === 'banner' && parts?.banner" :banner="parts.banner" />
  <MintlifyFooter v-else-if="props.part === 'footer' && parts?.footer" :footer="parts.footer" />
</template>
