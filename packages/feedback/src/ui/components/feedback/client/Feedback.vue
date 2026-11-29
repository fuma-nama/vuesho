<script setup lang="ts">
import { cva } from "class-variance-authority";
import { computed, shallowRef, toRef, type Directive } from "vue";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { Collapsible, CollapsibleContent } from "vuesho/ui/components/ui/collapsible";
import { useRoute } from "vuesho/client";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";
import { ThumbsDown, ThumbsUp } from "../../../icons";
import type { PageFeedback } from "../schema";
import { parsePageFeedbackResult, send, type FeedbackAction } from "./send";
import { useSubmissionStorage } from "./use-submission-storage";

const props = defineProps<{ action: FeedbackAction<PageFeedback> }>();

const rateButtonVariants = cva(
  "inline-flex items-center gap-2 px-3 py-2 rounded-full font-medium border text-sm [&_svg]:size-4 disabled:cursor-not-allowed",
  {
    variants: {
      active: {
        true: "bg-fd-accent text-fd-accent-foreground [&_svg]:fill-current",
        false: "text-fd-muted-foreground",
      },
    },
  },
);
const githubClass = cn(buttonVariants({ color: "primary" }), "text-xs");
const againClass = cn(buttonVariants({ color: "secondary" }), "text-xs");
const submitClass = cn(buttonVariants({ color: "outline" }), "w-fit px-3");
const vAutofocus: Directive<HTMLElement> = { mounted: (el) => el.focus() };

const t = useTranslations({ note: "feedback" });
const route = useRoute();
const pathname = toRef(() => route.path);
const { previous, setPrevious } = useSubmissionStorage(
  () => pathname.value,
  parsePageFeedbackResult,
);
const opinion = shallowRef<"good" | "bad" | null>(null);
const message = shallowRef("");
const isPending = shallowRef(false);

function submit(e?: Event) {
  if (opinion.value == null) return;

  const feedback: PageFeedback = {
    url: location.href,
    opinion: opinion.value,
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
      opinion.value = null;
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

function onOpenChange(v: boolean) {
  if (!v) opinion.value = null;
}

function submitAgain() {
  opinion.value = previous.value!.opinion;
  setPrevious(null);
}

const activeOpinion = computed(() => previous.value?.opinion ?? opinion.value);
</script>

<template>
  <Collapsible
    :open="opinion !== null || previous !== null"
    class="border-y py-3"
    @update:open="onOpenChange"
  >
    <div class="flex flex-row items-center gap-2">
      <p class="text-sm font-medium pe-2">{{ t("How is this guide?") }}</p>
      <button
        :disabled="previous !== null"
        :class="cn(rateButtonVariants({ active: activeOpinion === 'good' }))"
        @click="opinion = 'good'"
      >
        <ThumbsUp />
        {{ t("Good") }}
      </button>
      <button
        :disabled="previous !== null"
        :class="cn(rateButtonVariants({ active: activeOpinion === 'bad' }))"
        @click="opinion = 'bad'"
      >
        <ThumbsDown />
        {{ t("Bad") }}
      </button>
    </div>
    <CollapsibleContent class="mt-3">
      <div
        v-if="previous"
        class="px-3 py-6 flex flex-col items-center gap-3 bg-fd-card text-fd-muted-foreground text-sm text-center rounded-xl"
      >
        <p>{{ t("Thank you for your feedback!") }}</p>
        <div class="flex flex-row items-center gap-2">
          <a
            v-if="previous.response?.githubUrl"
            :href="previous.response.githubUrl"
            rel="noreferrer noopener"
            target="_blank"
            :class="githubClass"
          >
            {{ t("View on GitHub") }}
          </a>

          <button :class="againClass" @click="submitAgain">
            {{ t("Submit Again") }}
          </button>
        </div>
      </div>
      <form v-else class="flex flex-col gap-3" @submit="submit">
        <textarea
          v-model="message"
          v-autofocus
          required
          class="border rounded-lg bg-fd-secondary text-fd-secondary-foreground p-3 resize-none focus-visible:outline-none placeholder:text-fd-muted-foreground"
          :placeholder="t('Leave your feedback...', { note: 'input placeholder' })"
          @keydown="onKeyDown"
        />
        <button type="submit" :class="submitClass" :disabled="isPending">
          {{ t("Submit") }}
        </button>
      </form>
    </CollapsibleContent>
  </Collapsible>
</template>
