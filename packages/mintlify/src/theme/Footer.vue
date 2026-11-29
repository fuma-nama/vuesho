<script setup lang="ts">
import { computed, type CSSProperties } from "vue";
import { Link } from "vuesho/client";
import type { FooterData } from "./data";
import { renderSocialIcon } from "./socials";

const props = defineProps<{ footer: FooterData }>();

// The footer is styled with the CSS variables of the UI, so it needs no stylesheet of its own. Its props change when
// the reader switches the language, which keeps the component.
const socials = computed(() => Object.entries(props.footer.socials ?? {}));
const columns = computed(() => props.footer.links ?? []);
const grid = computed<CSSProperties>(() => ({
  display: "grid",
  gridTemplateColumns: `repeat(auto-fit, minmax(10rem, ${columns.value.length > 2 ? "1fr" : "16rem"}))`,
  gap: "2rem",
}));
const header: CSSProperties = {
  fontSize: "0.875rem",
  fontWeight: 600,
  color: "var(--color-fd-foreground)",
  marginBottom: "0.75rem",
};
const link: CSSProperties = {
  fontSize: "0.875rem",
  color: "var(--color-fd-muted-foreground)",
  textDecoration: "none",
};
const Icon = (props: { platform: string }) => renderSocialIcon(props.platform);
</script>

<template>
  <footer
    v-if="socials.length > 0 || columns.length > 0"
    :style="{
      marginTop: 'auto',
      borderTop: '1px solid var(--color-fd-border)',
      backgroundColor: 'var(--color-fd-card)',
    }"
  >
    <div
      :style="{
        maxWidth: '1400px',
        margin: '0 auto',
        padding: '2.5rem 1.5rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '2rem',
      }"
    >
      <div v-if="columns.length > 0" :style="grid">
        <nav v-for="(column, i) in columns" :key="i" :aria-label="column.header ?? 'Footer'">
          <p v-if="column.header" :style="header">{{ column.header }}</p>
          <ul
            :style="{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }"
          >
            <li v-for="(item, j) in column.items" :key="j">
              <Link :href="item.href" :style="link">{{ item.label }}</Link>
            </li>
          </ul>
        </nav>
      </div>
      <div v-if="socials.length > 0" :style="{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }">
        <a
          v-for="[platform, href] in socials"
          :key="platform"
          :href="href"
          :aria-label="platform"
          rel="noreferrer noopener"
          target="_blank"
          :style="{ color: 'var(--color-fd-muted-foreground)', display: 'inline-flex' }"
        >
          <Icon :platform="platform" />
        </a>
      </div>
    </div>
  </footer>
</template>
