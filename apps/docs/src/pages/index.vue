<script lang="ts">
const LINKS = [
  { text: "Docs", url: "/getting-started" },
  { text: "Plugins", url: "/plugins" },
  { text: "Changelog", url: "/changelog" },
];
</script>

<script setup lang="ts">
import { definePage, md, type MarkdownContext } from "vuesho/client";
import HomeLayout from "vuesho/layouts/home";
import { COPY } from "../landing/copy";
import LandingHero from "../landing/LandingHero.vue";

definePage({ data: { title: "Vuesho", description: COPY.lede } });

defineOptions({
  markdown: ({ component }: MarkdownContext) => md`
${component(LandingHero)}

${LINKS.map((link) => `- [${link.text}](${link.url})\n`)}
  `,
});

const layoutProps = { links: LINKS };
</script>

<template>
  <HomeLayout :layout-props="layoutProps">
    <LandingHero />
  </HomeLayout>
</template>
