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

/** `ofPage` gives the `colorMode` of the shown page, which the reader can't change. */
export function createColorMode(
  options: Required<ColorModeOptions>,
  ofPage: () => ColorModePreference | undefined = () => undefined,
): ColorModeState {
  const { default: fallback, fixed, attribute } = options;
  // A fixed color mode keeps no pick.
  const storageKey = options.fixed ? undefined : options.storageKey;
  const fixedMode = computed(() => ofPage() ?? (fixed ? fallback : undefined));
  const chosen = shallowRef<ColorModePreference | undefined>();
  const systemDark = shallowRef<boolean>();
  const started = shallowRef(false);

  /**
   * Applies a color mode to the document, as the inline script of a page in `server/color-mode.ts` does before the app
   * runs. It switches without transitions, so elements don't animate from one color mode to the other.
   */
  function applyColorMode(mode: ColorModePreference) {
    const css = document.createElement("style");
    css.textContent = "*,*::before,*::after{transition:none!important}";
    document.head.appendChild(css);

    const dark =
      mode === "dark" ||
      (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

    const root = document.documentElement;

    if (attribute === "class") {
      root.classList.remove("light", "dark");
      root.classList.add(dark ? "dark" : "light");
    } else {
      root.setAttribute(attribute, dark ? "dark" : "light");
    }

    root.style.colorScheme = dark ? "dark" : "light";

    // Forces a style recalculation, so the new color mode applies before transitions come back.
    void window.getComputedStyle(document.body);
    setTimeout(() => css.remove(), 1);
  }

  const preference = computed<ColorModePreference | undefined, ColorModePreference>({
    // Until the app starts the color mode, the choice of the reader is unknown, like on the server.
    get() {
      if (fixedMode.value) return fixedMode.value;
      if (!started.value) return undefined;
      return chosen.value ?? fallback;
    },
    // A fixed color mode keeps the choice, which shows once the color mode isn't fixed, as `setTheme()` of next-themes
    // stores a theme while `forcedTheme` shows.
    set(value) {
      chosen.value = value;
      if (!fixedMode.value) applyColorMode(value);

      try {
        if (storageKey) localStorage.setItem(storageKey, value);
      } catch {
        // Storage is blocked, so the choice lasts for this page only.
      }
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
    } catch {
      // Storage is blocked, so there is no stored choice.
    }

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

    // A navigation to or from a page with its own color mode changes the color mode of the document.
    const stopPage = watch(fixedMode, () => applyColorMode(preference.value!));
    return () => {
      media.removeEventListener("change", followSystemColorMode);
      window.removeEventListener("storage", followStoredColorMode);
      stopPage();
    };
  }

  return { preference, isDark, fixed: computed(() => fixedMode.value !== undefined), start };
}
