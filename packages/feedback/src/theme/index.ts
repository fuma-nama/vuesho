import type { PluginTheme } from "vuesho/client";
import FeedbackSlot from "./FeedbackSlot.vue";

export default {
  slots: { "page-bottom": FeedbackSlot },
} satisfies PluginTheme;
