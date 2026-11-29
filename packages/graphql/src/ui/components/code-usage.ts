import { computed, onMounted, shallowRef, toValue, type MaybeRefOrGetter, type Ref } from "vue";
import {
  selectCodeUsage as selectStoredCodeUsage,
  useCodeUsageId as useStoredCodeUsageId,
} from "@vuesho/api-docs/ui/components/example";

const storageKey = "fumadocs-graphql-code-usage";

export function selectCodeUsage(id: string) {
  selectStoredCodeUsage(storageKey, id);
}

/** The id of the language of code samples selected in the session, or `null` until one is selected. */
export function useCodeUsageId(): Readonly<Ref<string | null>> {
  return useStoredCodeUsageId(storageKey);
}

/** The headers of code samples, which send `Content-Type` themselves. */
export function codeUsageHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name in headers) {
    if (name.toLowerCase() !== "content-type") out[name] = headers[name];
  }

  return out;
}

const placeholderUrl = "https://api.example.com/graphql";

function resolveUrl(url: string): string {
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}

/** The URL of the endpoint for code samples. A relative URL resolves against the page once it is mounted. */
export function useEndpointUrl(url: MaybeRefOrGetter<string | undefined>): Readonly<Ref<string>> {
  const mounted = shallowRef(false);
  onMounted(() => {
    mounted.value = true;
  });

  return computed(() => {
    const value = toValue(url);
    if (!mounted.value) return value || placeholderUrl;
    return value ? resolveUrl(value) : placeholderUrl;
  });
}
