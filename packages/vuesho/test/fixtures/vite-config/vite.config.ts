// A Vite config that imports only `vite` and `vuesho/vite`. The declarations of `vuesho/vite` bring the types of Nitro,
// which type the `nitro` key (`test/site/types.test.ts`).
import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho()],
  nitro: {
    preset: "vercel",
    routeRules: { "/internal/**": { prerender: false } },
  },
});

export const unknown = defineConfig({
  // @ts-expect-error an option Nitro doesn't have
  nitro: { presett: "vercel" },
});
