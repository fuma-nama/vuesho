import {
  defineAsyncComponent,
  defineComponent,
  effectScope,
  inject,
  onBeforeUnmount,
  onMounted,
  shallowRef,
} from "vue";
import type { PluginTheme } from "vuesho/client";
import { OpenKey } from "../../ui/context";
import type AIChatPanel from "./AIChat.vue";
import { AppChatKey } from "./context";

/**
 * The panel of the chat, which loads on the first open: props `suggestions`, slots `description` and `renderPart`,
 * which renders a part other than text, after the parts of the built-in tools.
 */
export const AIChat: typeof AIChatPanel = defineAsyncComponent(() => import("./AIChat.vue"));

// The shortcuts of `AIChatProvider`, `Ctrl + /` and `Escape`, on every page, from a slot of the root, since the chat
// itself loads on the first open.
const ChatShortcuts = defineComponent({
  name: "AIChatShortcuts",
  setup() {
    const { open, setOpen } = inject(OpenKey)!;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && open.value) {
        setOpen(false);
        e.preventDefault();
      } else if (e.key === "/" && (e.metaKey || e.ctrlKey) && !open.value) {
        setOpen(true);
        e.preventDefault();
      }
    }

    onMounted(() => window.addEventListener("keydown", onKeyDown));
    onBeforeUnmount(() => window.removeEventListener("keydown", onKeyDown));

    return () => null;
  },
});

/**
 * The theme of `chatPlugin()`: the open state on the app, which `useAIChat()` of `@vuesho/ai/ui` reads, the panel and
 * a floating Ask AI button in the layouts, and the shortcuts, `Ctrl + /` and `Escape`.
 */
const theme: PluginTheme = {
  slots: { "layout-bottom": ChatShortcuts },
  enhanceApp({ app }) {
    const open = shallowRef(false);
    const scope = effectScope(true);

    // The theme provides the contexts of `@vuesho/ai/ui` itself rather than with `AIChatProvider`: the layouts read
    // whether the chat is open on every page, so the open state is the app's, while the chat loads on the first open.
    app.provide(OpenKey, { open, setOpen: (value) => void (open.value = value) });
    app.provide(AppChatKey, { scope });
    app.onUnmount(() => scope.stop());
  },
  layoutProps() {
    const { open, setOpen } = inject(OpenKey)!;

    return () => ({
      aiChat: { open: open.value, onOpenChange: setOpen, panel: AIChat, trigger: true },
    });
  },
};

export default theme;
