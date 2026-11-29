import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho(), tailwindcss()],
});
