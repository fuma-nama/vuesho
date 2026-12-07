import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue";
import { useTranslations } from "vuesho/ui/translate";

export function useLabel(action: MaybeRefOrGetter<"send" | "receive">): ComputedRef<string> {
  const t = useTranslations({ note: "message direction" });
  return computed(() => (toValue(action) === "send" ? t("Receive") : t("Send")));
}
