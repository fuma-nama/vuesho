import { createHash } from "node:crypto";
import type { ColorModeOptions } from "../site/color-mode";
import type { HeadTag } from "../site/head";

// It does what `applyColorMode()` of `app/color-mode.ts` does, after reading the reader's pick. The options are
// attributes of the script, which a hash of a Content-Security-Policy doesn't cover, so its text is the same on every
// page of every site, and so is its hash. The text is a literal rather than the source of `applyColorMode()`, since a
// bundler prints a function again in its own way, so the server of a site would send another text than the one hashed
// where the config imports `vuesho/config`.
const SCRIPT = [
  "(function(o){var m=o.mode;",
  "if(o.storageKey)try{m=localStorage.getItem(o.storageKey)||m}catch(e){}",
  "var d=m==='dark'||m==='system'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light',",
  "r=document.documentElement;",
  "if(o.attribute==='class'){r.classList.remove('light','dark');r.classList.add(d)}",
  "else r.setAttribute(o.attribute,d);",
  "r.style.colorScheme=d})(document.currentScript.dataset)",
].join("");

/**
 * The hash of the inline script that applies the color mode before the first paint, as a source of `script-src` in a
 * Content-Security-Policy, like `'sha256-…'`. It is the same on every page of every site of a version of Vuesho.
 */
export const colorModeScriptHash = `'sha256-${createHash("sha256").update(SCRIPT).digest("base64")}'`;

/** The inline script of a page that applies its color mode before the first paint. */
export function createColorModeScript(colorMode: Required<ColorModeOptions>): HeadTag {
  return {
    tag: "script",
    attrs: {
      "data-mode": colorMode.default,
      "data-attribute": colorMode.attribute,
      ...(!colorMode.fixed && { "data-storage-key": colorMode.storageKey }),
    },
    content: SCRIPT,
  };
}
