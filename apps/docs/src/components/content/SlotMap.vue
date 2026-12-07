<script setup lang="ts">
import { md, type MarkdownContext } from "vuesho/client";
import { Tab, Tabs } from "vuesho/ui/components/tabs";
import SlotBox from "../SlotBox.vue";
import { adding, descriptions, replacingDesktop, replacingMobile, slotsOf } from "../slot-map";

type Props = { kind?: "add" | "replace" };
const props = withDefaults(defineProps<Props>(), { kind: "add" });

defineOptions({
  markdown: ({ props }: MarkdownContext<Props>) => {
    const slots =
      props.kind === "replace" ? slotsOf(replacingDesktop, replacingMobile) : slotsOf(adding);
    return `\n${slots.map((slot) => `- ${md.code(slot)}: ${descriptions[slot]}`).join("\n")}\n\n`;
  },
});
</script>

<template>
  <Tabs v-if="props.kind === 'replace'" :items="['Desktop', 'Mobile']">
    <Tab value="Desktop" class="@container not-prose">
      <SlotBox :box="replacingDesktop" />
    </Tab>
    <Tab value="Mobile" class="@container not-prose">
      <div class="mx-auto max-w-sm">
        <SlotBox :box="replacingMobile" />
      </div>
    </Tab>
  </Tabs>
  <div v-else class="@container not-prose my-6 rounded-xl border border-fd-border bg-fd-card p-3">
    <SlotBox :box="adding" />
  </div>
</template>
