import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { registerTS, type SFCScriptCompileOptions } from "vue/compiler-sfc";

const INSTALL =
  "Vue's SFC compiler resolves the prop types that a component imports from a package with the JS API of TypeScript 6, which TypeScript 7 doesn't have: install `@typescript/typescript6`.";

/**
 * The files of Vue's SFC compiler, which resolves the prop types that a component imports from a relative path with
 * them instead of with TypeScript.
 */
export const sfcFiles: NonNullable<SFCScriptCompileOptions["fs"]> = {
  fileExists: existsSync,
  readFile: (file) => (existsSync(file) ? readFileSync(file, "utf8") : undefined),
  realpath: realpathSync,
};

/**
 * Gives Vue's SFC compiler the JS API of TypeScript 6, which resolves the prop types that a component imports from a
 * package and which TypeScript 7 doesn't have: `@typescript/typescript6`, or `typescript` before 7, from `root`. Call
 * it after the plugin of Vue has loaded its compiler, whose `vue/compiler-sfc/register-ts.js` registers `typescript`.
 */
export function registerSfcTypeScript(root: string): void {
  const require = createRequire(path.join(root, "package.json"));
  const load = (name: string): { sys?: unknown } | undefined => {
    try {
      return require(name);
    } catch (error) {
      const { code, message } = error as { code?: unknown; message?: unknown };
      const missing = new RegExp(`Cannot find module ['"]${name}['"]`);
      if (code === "MODULE_NOT_FOUND" && missing.test(String(message))) return undefined;
      throw error;
    }
  };

  // `registerTS()` is the compiler's one way to load TypeScript, marked private
  // (https://github.com/vuejs/core/blob/v3.5.46/packages/vue/compiler-sfc/register-ts.js). The compiler replaces an
  // error of the loader with one that names no fix, so a missing API fails where the compiler first reads it, which
  // reports the message with the file.
  registerTS(() => {
    for (const name of ["@typescript/typescript6", "typescript"]) {
      const ts = load(name);
      if (ts?.sys) return ts as never;
    }

    return new Proxy(
      {},
      {
        get() {
          throw new Error(INSTALL);
        },
      },
    ) as never;
  });
}
