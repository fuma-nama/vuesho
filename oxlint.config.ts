import { defineConfig } from "oxlint";

export default defineConfig({
  jsPlugins: ["./scripts/oxlint-plugin.ts"],
  rules: {
    curly: ["error", "multi-line"],
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            regex: "^(react|react-dom|next)(/|$)",
            message: "Vuesho uses Vue: port the React code instead.",
          },
          {
            group: ["@base-ui/*", "@base-ui-components/*", "@radix-ui/*"],
            message: "A primitive of Base UI or Radix UI becomes one of Reka UI.",
          },
          {
            group: [
              "fumadocs-ui",
              "fumadocs-ui/*",
              "@fumadocs/base-ui",
              "@fumadocs/base-ui/*",
              "@fumadocs/radix-ui",
              "@fumadocs/radix-ui/*",
            ],
            message: "The UI of Fumadocs is ported to Vue, in `vuesho/ui`.",
          },
        ],
      },
    ],
  },
  overrides: [
    {
      files: ["packages/*/src/**"],
      rules: {
        "vuesho/no-top-level-side-effects": "error",
        "vuesho/no-top-level-browser-globals": "error",
      },
    },
    {
      files: [
        "packages/*/src/**/bin.ts",
        "packages/*/src/**/entry-client.ts",
        "packages/testing/**",
      ],
      rules: {
        "vuesho/no-top-level-side-effects": "off",
        "vuesho/no-top-level-browser-globals": "off",
      },
    },
    {
      files: ["packages/*/src/ui/**"],
      rules: { "vuesho/ui-folder-imports": "error" },
    },
  ],
});
