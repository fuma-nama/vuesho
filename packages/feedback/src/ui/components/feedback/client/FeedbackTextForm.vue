<script setup lang="ts">
import { shallowRef, toRef, type Directive } from "vue";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useRoute } from "vuesho/client";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";
import { CornerDownRightIcon } from "../../../icons";
import type { BlockFeedback } from "../schema";
import { parseBlockFeedbackResult, send, type FeedbackAction } from "./send";
import { useSubmissionStorage } from "./use-submission-storage";

// The `container` prop of Fumapress is the fallthrough attributes of the root here.
const props = defineProps<{
  action: FeedbackAction<BlockFeedback>;
  blockId: string;
  selection: string;
}>();
const emit = defineEmits<{ close: [] }>();

const thanksClass =
  "flex flex-col items-center justify-center gap-2 text-fd-muted-foreground text-center";
const githubClass = cn(buttonVariants({ color: "primary" }), "text-xs");
const againClass = cn(buttonVariants({ color: "secondary" }), "text-xs");
const submitClass = cn(buttonVariants({ variant: "primary", size: "sm" }), "gap-1.5");
const closeClass = cn(buttonVariants({ variant: "secondary", size: "sm" }), "gap-1.5");
const vAutofocus: Directive<HTMLElement> = { mounted: (el) => el.focus() };

const t = useTranslations();
const tFeedback = useTranslations({ note: "feedback" });
const route = useRoute();
const pathname = toRef(() => route.path);
const { previous, setPrevious } = useSubmissionStorage(
  () => `${pathname.value}-${props.blockId}`,
  parseBlockFeedbackResult,
);
const message = shallowRef("");
const isPending = shallowRef(false);

function submit(e?: Event) {
  const feedback: BlockFeedback = {
    blockId: props.blockId,
    blockBody: props.selection,
    url: location.href,
    message: message.value,
  };
  isPending.value = true;
  const sent = send(props.action, feedback)
    .then((response) => {
      setPrevious({
        response,
        ...feedback,
      });
      message.value = "";
    })
    .finally(() => {
      isPending.value = false;
    });

  e?.preventDefault();
  return sent;
}

function onKeyDown(e: KeyboardEvent) {
  if (!e.shiftKey && e.key === "Enter") {
    return submit(e);
  }
}
</script>

<template>
  <div v-if="previous" :class="thanksClass">
    <p>{{ t("Thank you for your feedback!", { note: "feedback" }) }}</p>
    <div class="flex flex-row items-center gap-2">
      <a
        v-if="previous.response?.githubUrl"
        :href="previous.response.githubUrl"
        rel="noreferrer noopener"
        target="_blank"
        :class="githubClass"
      >
        {{ t("View on GitHub", { note: "feedback" }) }}
      </a>

      <button :class="againClass" @click="setPrevious(null)">
        {{ t("Submit Again", { note: "feedback" }) }}
      </button>
    </div>
  </div>

  <form v-else class="flex flex-col gap-2" @submit="submit">
    <textarea
      v-model="message"
      v-autofocus
      required
      class="border rounded-lg bg-fd-secondary text-fd-secondary-foreground p-3 resize-none focus-visible:outline-none placeholder:text-fd-muted-foreground"
      :placeholder="tFeedback('Leave your feedback...', { note: 'input placeholder' })"
      @keydown="onKeyDown"
    />
    <div class="grid grid-cols-2 gap-2 mt-auto">
      <button type="submit" :class="submitClass" :disabled="isPending">
        <CornerDownRightIcon class="size-4" />
        {{ t("Submit", { note: "feedback" }) }}
      </button>
      <button type="button" :class="closeClass" :disabled="isPending" @click="emit('close')">
        {{ t("Close", { note: "feedback popover" }) }}
      </button>
    </div>
  </form>
</template>
