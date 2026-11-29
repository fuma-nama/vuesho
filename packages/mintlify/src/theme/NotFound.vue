<script setup lang="ts">
import { onMounted } from "vue";
import { Link, addBasePath, type ViewPageOf } from "vuesho/client";
import HomeLayout from "vuesho/layouts/home";
import { useTranslations } from "vuesho/ui/translate";
import type { NotFoundProps } from "./data";
import { renderInlineMarkdown } from "./inline-markdown";

const props = defineProps<{
  page: ViewPageOf<{ "mintlify.404": NotFoundProps }, "mintlify.404">;
}>();

const t = useTranslations({ note: "404 not found page" });
// The head of the page has a refresh to the home page too, which works without JavaScript.
onMounted(() => {
  if (props.page.props.redirect) window.location.replace(addBasePath(props.page.props.home));
});
const Description = () => renderInlineMarkdown(props.page.props.description ?? "");
</script>

<template>
  <HomeLayout>
    <div
      v-if="!page.props.redirect"
      :style="{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        flex: 1,
        gap: '1rem',
        padding: '4rem 1.5rem',
      }"
    >
      <h1 :style="{ fontSize: '2rem', fontWeight: 700 }">{{ page.props.title }}</h1>
      <p
        v-if="page.props.description"
        :style="{ color: 'var(--color-fd-muted-foreground)', maxWidth: '32rem' }"
      >
        <Description />
      </p>
      <Link
        :href="page.props.home"
        :style="{ color: 'var(--color-fd-primary)', fontWeight: 500, textDecoration: 'none' }"
      >
        {{ t("Back to Home") }}
      </Link>
    </div>
  </HomeLayout>
</template>
