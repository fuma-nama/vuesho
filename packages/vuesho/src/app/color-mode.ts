import { computed, shallowRef, watch, type Ref, type WritableComputedRef } from "vue";
import type { ColorModeOptions, ColorModePreference } from "../site/color-mode";

/** The color mode of the page, as `useColorMode()` gives it. */
export interface ColorMode {
  /** What the reader picked, or the default, `undefined` on the server and until the app is mounted unless fixed. */
  preference: WritableComputedRef<ColorModePreference | undefined, ColorModePreference>;
  /** Whether the page is dark, `undefined` on the server and until the app is mounted. */
  isDark: Readonly<Ref<boolean | undefined>>;
}

export interface ColorModeState extends ColorMode {
  /** Whether the reader can't pick, as the color mode is fixed or the page has its own. */
  fixed: Readonly<Ref<boolean>>;
  start: () => () => void;
}

function withoutTransitions(change: () => void): void {
  const css = document.createElement("style");
  css.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.appendChild(css);

  change();

  forceStyleRecalc();
  setTimeout(() => css.remove(), 1);
}

function forceStyleRecalc(): void {
  void window.getComputedStyle(document.body);
}

export function createColorMode(
  options: Required<ColorModeOptions>,
  ofPage: () => ColorModePreference | undefined = () => undefined,
): ColorModeState {
  const { default: fallback, fixed, attribute } = options;
  const storageKey = options.fixed ? undefined : options.storageKey;
  const fixedMode = computed(() => ofPage() ?? (fixed ? fallback : undefined));
  const chosen = shallowRef<ColorModePreference | undefined>();
  const systemDark = shallowRef<boolean>();
  const started = shallowRef(false);

  function applyColorMode(mode: ColorModePreference) {
    const dark =
      mode === "dark" ||
      (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

    const root = document.documentElement;

    withoutTransitions(() => {
      if (attribute === "class") {
        root.classList.remove("light", "dark");
        root.classList.add(dark ? "dark" : "light");
      } else {
        root.setAttribute(attribute, dark ? "dark" : "light");
      }

      root.style.colorScheme = dark ? "dark" : "light";
    });
  }

  const preference = computed<ColorModePreference | undefined, ColorModePreference>({
    get() {
      if (fixedMode.value) return fixedMode.value;
      if (!started.value) return undefined;
      return chosen.value ?? fallback;
    },
    set(value) {
      chosen.value = value;
      if (!fixedMode.value) applyColorMode(value);

      try {
        if (storageKey) localStorage.setItem(storageKey, value);
      } catch {}
    },
  });

  const isDark = computed(() => {
    const mode = preference.value;
    if (mode === "system") return systemDark.value;
    if (mode === undefined) return undefined;
    return mode === "dark";
  });

  function start() {
    const read = (value: string | null) =>
      value === "light" || value === "dark" || value === "system" ? value : undefined;

    try {
      if (storageKey) chosen.value = read(localStorage.getItem(storageKey));
    } catch {}

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    systemDark.value = media.matches;
    started.value = true;

    const followSystemColorMode = (event: MediaQueryListEvent) => {
      systemDark.value = event.matches;
      if (preference.value === "system") applyColorMode("system");
    };

    const followStoredColorMode = (event: StorageEvent) => {
      if (!storageKey || event.key !== storageKey) return;
      chosen.value = read(event.newValue);
      if (!fixedMode.value) applyColorMode(chosen.value ?? fallback);
    };

    media.addEventListener("change", followSystemColorMode);
    window.addEventListener("storage", followStoredColorMode);

    const stopPage = watch(fixedMode, () => applyColorMode(preference.value!));
    return () => {
      media.removeEventListener("change", followSystemColorMode);
      window.removeEventListener("storage", followStoredColorMode);
      stopPage();
    };
  }

  return { preference, isDark, fixed: computed(() => fixedMode.value !== undefined), start };
}
