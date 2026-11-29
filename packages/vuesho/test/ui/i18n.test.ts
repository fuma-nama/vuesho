// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { createApp, h, shallowRef, type Ref } from "vue";
import { mount } from "@vuesho/testing/dom";
import { routerKey } from "../../src/app/composables";
import { I18nProvider, useI18n, type I18nProviderProps } from "../../src/ui/contexts/i18n";

const locales = [
  { name: "English", locale: "en" },
  { name: "中文", locale: "cn" },
];

/** Mounts the provider on the page `/docs/a`, and gives the change of language of its context. */
function mountProvider(props: I18nProviderProps) {
  const push = vi.fn();
  let onChange: ((value: string) => void) | undefined;
  const Probe = () => {
    onChange = useI18n().onChange;
    return null;
  };
  const app = createApp({
    render: () =>
      h(
        I18nProvider,
        { locales, defaultLanguage: "en", hideLocale: "default-locale", ...props },
        () => h(Probe),
      ),
  });
  app.provide(routerKey, { push, currentRoute: shallowRef({ path: "/docs/a" }) } as never);
  mount(app);
  return { push, change: (value: string) => onChange!(value) };
}

test("a change of language goes to the page in that language", () => {
  const { push, change } = mountProvider({ locale: "en" });
  change("cn");
  expect(push).toHaveBeenCalledWith("/cn/docs/a");
});

test("`v-model:locale` replaces the change of page", () => {
  const locale: Ref<string> = shallowRef("en");
  const { push, change } = mountProvider({
    locale: locale.value,
    "onUpdate:locale": (value) => {
      locale.value = value;
    },
  });
  change("cn");
  expect(locale.value).toBe("cn");
  expect(push).not.toHaveBeenCalled();
});
