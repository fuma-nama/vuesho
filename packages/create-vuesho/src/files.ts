import type { PackageManager } from "./package-manager";
import { getRunCommand } from "./target";
import { getRange } from "./versions";

/**
 * A search service: the packages a site installs, the options of the plugin with the public search key, and the
 * variables of the keys that stay on the server, which `.env.local` lists empty.
 */
export interface Service {
  /** The name of the service in the notes of the command. */
  label: string;
  packages: readonly [plugin: string, client: string];
  plugin: string;
  options: readonly string[];
  /** The variable of the key that writes the index. */
  env: string;
  /** The variable of the key the server searches with, for a service that searches on the server. */
  serverEnv?: string;
}

/** The search services, by their value of `--search`. */
export const SERVICES = {
  "orama-cloud": {
    label: "Orama Cloud",
    packages: ["@vuesho/orama-cloud", "@orama/core"],
    plugin: "oramaCloudPlugin",
    options: [
      'projectId: "YOUR_PROJECT_ID"',
      'apiKey: "YOUR_PUBLIC_API_KEY"',
      'datasource: "YOUR_DATASOURCE_ID"',
    ],
    env: "ORAMA_PRIVATE_API_KEY",
  },
  algolia: {
    label: "Algolia",
    packages: ["@vuesho/algolia", "algoliasearch"],
    plugin: "algoliaPlugin",
    options: ['appId: "YOUR_APP_ID"', 'apiKey: "YOUR_SEARCH_API_KEY"', 'indexName: "docs"'],
    env: "ALGOLIA_WRITE_API_KEY",
  },
  meilisearch: {
    label: "Meilisearch",
    packages: ["@vuesho/meilisearch", "meilisearch"],
    plugin: "meilisearchPlugin",
    options: ['host: "YOUR_INSTANCE_URL"', 'apiKey: "YOUR_SEARCH_API_KEY"', 'indexName: "docs"'],
    env: "MEILISEARCH_ADMIN_KEY",
  },
  typesense: {
    label: "Typesense",
    packages: ["@vuesho/typesense", "typesense"],
    plugin: "typesensePlugin",
    options: [
      'nodes: [{ url: "YOUR_SERVER_URL" }]',
      'apiKey: "YOUR_SEARCH_ONLY_API_KEY"',
      'collectionName: "docs"',
    ],
    env: "TYPESENSE_ADMIN_API_KEY",
  },
  mixedbread: {
    label: "Mixedbread",
    packages: ["@vuesho/mixedbread", "@mixedbread/sdk"],
    plugin: "mixedbreadPlugin",
    options: ['storeIdentifier: "YOUR_STORE_ID"'],
    env: "MXBAI_WRITE_API_KEY",
    // The default of the plugin's `apiKey`.
    serverEnv: "MXBAI_API_KEY",
  },
} as const satisfies Record<string, Service>;

/**
 * The providers of the AI chat, with the package of the provider, the variable of its key, and the declarations and
 * the plugin of the config. OpenRouter and LLMGateway answer with the current Sonnet model of Anthropic unless a
 * variable of the environment names another, since the model of Fumadocs' chat routes, `anthropic/claude-3.5-sonnet`,
 * is retired. Inkeep's API speaks the protocol of OpenAI, and gives the sources of an answer as the input of a tool,
 * `provideLinks`, as in the template `ai/inkeep` of create-fumadocs-app.
 */
export const CHATS = {
  openrouter: {
    name: "OpenRouter",
    package: "@openrouter/ai-sdk-provider",
    imports: [["@openrouter/ai-sdk-provider", "createOpenRouter"]],
    env: "OPENROUTER_API_KEY",
    declaration: `const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY,
});
const model = process.env.OPENROUTER_MODEL ?? "anthropic/claude-sonnet-5.5";`,
    plugin: "chatPlugin({ model: openrouter.chat(model) })",
  },
  llmgateway: {
    name: "LLMGateway",
    package: "@llmgateway/ai-sdk-provider",
    imports: [["@llmgateway/ai-sdk-provider", "createLLMGateway"]],
    env: "LLM_GATEWAY_API_KEY",
    declaration: `const llmgateway = createLLMGateway({
  apiKey: process.env.LLM_GATEWAY_API_KEY,
});
const model = process.env.LLM_GATEWAY_MODEL ?? "claude-sonnet-5-5";`,
    plugin: "chatPlugin({ model: llmgateway.chat(model) })",
  },
  inkeep: {
    name: "Inkeep",
    package: "@ai-sdk/openai-compatible",
    imports: [
      ["@ai-sdk/openai-compatible", "createOpenAICompatible"],
      ["ai", "tool"],
      ["zod", "z"],
    ],
    env: "INKEEP_API_KEY",
    declaration: `const inkeep = createOpenAICompatible({
  name: "inkeep",
  apiKey: process.env.INKEEP_API_KEY,
  baseURL: "https://api.inkeep.com/v1",
});
// Inkeep gives the sources of an answer as the input of \`provideLinks\`, which
// src/theme.ts shows in the chat.
const link = z.looseObject({ url: z.string(), title: z.string().nullish() });
export const tools = {
  provideLinks: tool({
    inputSchema: z.object({ links: z.array(link).nullish() }),
  }),
};`,
    plugin: 'chatPlugin({ model: inkeep("inkeep-qa-expert"), tools })',
  },
} as const;

export type Search = "default" | keyof typeof SERVICES;
export type AIChat = keyof typeof CHATS;
export type Linter = keyof typeof LINTERS;
export const searches = ["default", ...Object.keys(SERVICES)] as Search[];
export const aiChats = Object.keys(CHATS) as AIChat[];

/** The choices of the site, which every kind of target writes. */
export interface SiteChoices {
  /** `site.name`. */
  name: string;
  search: Search;
  aiChat?: AIChat;
  i18n: boolean;
}

/** The site of the documentation of Vuesho. Each page is also served as Markdown at its path with `.md`. */
export const DOCS_URL = "https://vuesho.dev";

// The files are written as Biome formats them, so `biome check` passes on a new site: lines of 80 characters at most,
// and arguments on one line when they fit there.
const MAX_LINE = 80;

/** `vuesho.config.ts`. */
export function generateConfigFile({ name, search, aiChat, i18n }: SiteChoices): string {
  const imports: (readonly [from: string, names: string])[] = [
    ["vuesho/config", "createSite, recommendedPreset"],
    ["vuesho/content", "defineDocs"],
    ["vuesho/og", "ogImagePlugin"],
  ];
  const declarations = ["const docs = defineDocs();"];
  const plugins = [
    search === "default" ? "recommendedPreset()" : "recommendedPreset({ search: false })",
    "ogImagePlugin()",
  ];

  if (i18n) {
    imports.push(["vuesho/i18n", "defineI18n"]);
    declarations.push(`const i18n = defineI18n({
  languages: ["en", "cn"],
  defaultLanguage: "en",
  hideLocale: "default-locale",
});`);
  }
  if (search !== "default") {
    const { packages, plugin, options, env } = SERVICES[search];
    imports.push([packages[0], plugin]);
    const lines = [...options, `writeApiKey: process.env.${env}`];
    plugins.push(`${plugin}({\n${lines.map((line) => `  ${line},`).join("\n")}\n})`);
  }
  if (aiChat) {
    const chat = CHATS[aiChat];
    imports.push(["@vuesho/ai/chat", "chatPlugin"], ...chat.imports);
    declarations.push(chat.declaration);
    plugins.push(chat.plugin);
  }

  // Biome sorts the imports by their source.
  imports.sort(([a], [b]) => (a < b ? -1 : 1));

  // The plugins on one line when they fit there, and else one per line.
  let pluginsCall = `  .plugins(${plugins.join(", ")})`;
  if (pluginsCall.length > MAX_LINE || pluginsCall.includes("\n")) {
    const lines = plugins.map((plugin) => `${plugin.replace(/^/gm, "    ")},`);
    pluginsCall = `  .plugins(\n${lines.join("\n")}\n  )`;
  }

  const languages = i18n
    ? `
      languages: {
        en: { label: "English" },
        cn: { label: "中文", lang: "zh-TW" },
      },`
    : "";

  return `${imports.map(([from, names]) => `import { ${names} } from "${from}";`).join("\n")}

${declarations.join("\n\n")}

// The docs are at /docs, beside the landing page of src/pages/index.vue.
export default createSite(docs.toSource(), { ${i18n ? "i18n, " : ""}baseSlugs: ["docs"] })
${pluginsCall}
  .config({
    site: {
      name: ${JSON.stringify(name)},
      // The URL of the deployed site, for the sitemap, the RSS feed and the
      // Open Graph images:
      // baseUrl: "https://example.com",
      // The repository, for the link to it and the edit link of each page:
      // git: { user: "acme", repo: "docs" },${languages}
    },
  });
`;
}

/**
 * The theme module of a site with Inkeep, `src/theme.ts`, which gives the panel of the chat the description and the
 * sources of the template of create-fumadocs-app.
 */
export function generateThemeFile({ aiChat }: SiteChoices): string | undefined {
  if (aiChat !== "inkeep") return;
  return `import type { ChatUIMessage } from "@vuesho/ai/chat";
import { AIChat } from "@vuesho/ai/theme/chat";
import { AIChatSources } from "@vuesho/ai/ui";
import { h } from "vue";
import { defineTheme } from "vuesho/theme";
import defaultTheme from "vuesho/theme/default";
import type app from "../vuesho.config";
import type { tools } from "../vuesho.config";

const description = () => [
  "Answers from the docs, powered by ",
  h(
    "a",
    {
      href: "https://inkeep.com",
      target: "_blank",
      rel: "noreferrer noopener",
      class:
        "font-medium text-fd-foreground underline-offset-4 hover:underline",
    },
    "Inkeep AI",
  ),
  ".",
];

type Part = ChatUIMessage<typeof tools>["parts"][number];

// The sources of an answer, from the tool \`provideLinks\` of vuesho.config.ts,
// once its input has streamed in.
function renderPart({ part }: { part: Part }) {
  if (part.type !== "tool-provideLinks") return;
  if (part.state === "input-streaming") return;
  return h(AIChatSources, { sources: part.input?.links ?? [] });
}

export default defineTheme<typeof app>({
  extends: defaultTheme,
  layoutProps: () => ({
    aiChat: { panel: () => h(AIChat, null, { description, renderPart }) },
  }),
});
`;
}

/** The pages of the site, by their path from its folder. */
export function generateContentFiles(i18n: boolean, contentDir: string): Record<string, string> {
  const files: Record<string, string> = {
    "content/index.md": `---
title: Hello World
description: Your first document
---

Welcome to the docs! You can edit this page in \`${contentDir}/index.md\`.
Each Markdown file in \`${contentDir}\` is a page, which the sidebar lists.

## Next Steps

<Cards>
  <Card title="Learn more about Vuesho" href="${DOCS_URL}" />
</Cards>
`,
  };

  if (i18n) {
    files["content/index.cn.md"] = `---
title: 你好，世界
description: 你的第一份文檔
---

歡迎來到文檔！你可以在 \`${contentDir}/index.cn.md\` 編輯這個頁面。
`;
  }

  return files;
}

/**
 * The landing page, `src/pages/index.vue`, with the parts of VitePress's home layout: a hero with actions, features
 * and a footer. Its styles use the colors of the theme, so it needs no Tailwind CSS.
 */
export function generateHomePage(i18n: boolean): string {
  const script = i18n
    ? `const { name, description, lang, localizePath } = useSite();
const docsUrl = computed(() => localizePath(lang.value, "/docs"));`
    : `const { name, description } = useSite();
const docsUrl = "/docs";`;

  return `<script setup lang="ts">
${i18n ? 'import { computed } from "vue";\n' : ""}import { Link, useSite } from "vuesho/client";
import HomeLayout from "vuesho/layouts/home";

${script}

const features = [
  { title: "Markdown", details: "Write pages in Markdown, with Vue components." },
  { title: "Search", details: "Search every page, with no setup." },
  { title: "Vite", details: "Start in an instant, and update as you type." },
];
</script>

<template>
  <HomeLayout>
    <main class="home">
      <section class="hero">
        <h1>{{ name }}</h1>
        <p>{{ description ?? "Documentation built with Vuesho." }}</p>
        <div class="actions">
          <Link :href="docsUrl" class="action primary">Get Started</Link>
          <Link href="${DOCS_URL}" class="action">Learn Vuesho</Link>
        </div>
      </section>
      <section class="features">
        <div v-for="feature in features" :key="feature.title" class="feature">
          <h2>{{ feature.title }}</h2>
          <p>{{ feature.details }}</p>
        </div>
      </section>
    </main>
    <footer class="footer">Released under the MIT License.</footer>
  </HomeLayout>
</template>

<style scoped>
.home {
  width: 100%;
  max-width: 64rem;
  margin: 0 auto;
  padding: 6rem 1.5rem;
}

.hero {
  text-align: center;
}

.hero h1 {
  font-size: 3rem;
  font-weight: 700;
}

.hero p {
  margin-top: 1rem;
  font-size: 1.25rem;
  color: var(--color-fd-muted-foreground);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
  margin-top: 2rem;
}

.action {
  padding: 0.5rem 1.25rem;
  border: 1px solid var(--color-fd-border);
  border-radius: 9999px;
  font-weight: 500;
}

.action.primary {
  border-color: transparent;
  background: var(--color-fd-primary);
  color: var(--color-fd-primary-foreground);
}

.features {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: 1rem;
  margin-top: 4rem;
}

.feature {
  padding: 1.5rem;
  border: 1px solid var(--color-fd-border);
  border-radius: 0.75rem;
  background: var(--color-fd-card);
}

.feature h2 {
  font-weight: 600;
}

.feature p {
  margin-top: 0.5rem;
  font-size: 0.875rem;
  color: var(--color-fd-muted-foreground);
}

.footer {
  padding: 2rem 1.5rem;
  border-top: 1px solid var(--color-fd-border);
  text-align: center;
  font-size: 0.875rem;
  color: var(--color-fd-muted-foreground);
}
</style>
`;
}

/** The variables of the environment that a site reads for its services, without their values. */
export function listEnvKeys({ search, aiChat }: SiteChoices): string[] {
  const service: Service | undefined = search === "default" ? undefined : SERVICES[search];

  return [service?.env, service?.serverEnv, aiChat && CHATS[aiChat].env].filter(
    (key) => key !== undefined,
  );
}

/** The packages a site installs, by whether they are dependencies or devDependencies. */
export function listDependencies(
  { search, aiChat }: SiteChoices,
  linter?: Linter,
  typescript = true,
) {
  const dependencies = ["vuesho", "vue", "takumi-js"];
  const devDependencies = ["vite"];
  if (typescript) devDependencies.push("typescript", "vue-tsc", "@types/node");
  if (search !== "default") dependencies.push(...SERVICES[search].packages);
  if (aiChat) dependencies.push("@vuesho/ai", "ai", "@ai-sdk/vue", "zod", CHATS[aiChat].package);
  if (linter) devDependencies.push(LINTERS[linter].package);

  return { dependencies: getRanges(dependencies), devDependencies: getRanges(devDependencies) };
}

/** The packages by name, sorted, with the ranges a site lists. */
const getRanges = (names: string[]) =>
  Object.fromEntries(names.sort().map((name) => [name, getRange(name)]));

/** The files of a new project around the site: the manifest, the config of the tools and the readmes. */
export function generateProjectFiles(
  choices: SiteChoices,
  packageName: string,
  packageManager: PackageManager,
  linter?: Linter,
) {
  const scripts: Record<string, string> = {
    dev: "vuesho dev",
    build: "vuesho build",
    preview: "vuesho preview",
    "types:check": "vuesho prepare && vue-tsc --noEmit",
    // The files that editors and the type check read, so the editor checks pages from the first install.
    postinstall: "vuesho prepare",
  };
  const files: Record<string, string> = {
    "tsconfig.json": TSCONFIG,
    ".gitignore": `node_modules
.output
.env
.env.local
`,
    "README.md": `# ${choices.name}

A docs site built with [Vuesho](${DOCS_URL}).

## Development

Start the development server, then edit the pages in \`content/\`:

\`\`\`sh
${getRunCommand(packageManager, "dev")}
\`\`\`

Build the site into \`.output\`, and preview the build:

\`\`\`sh
${getRunCommand(packageManager, "build")}
${getRunCommand(packageManager, "preview")}
\`\`\`

\`vuesho.config.ts\` configures the site. Learn more in the
[documentation of Vuesho](${DOCS_URL}).
`,
    "AGENTS.md": `# Vuesho

This site is built with [Vuesho](${DOCS_URL}), a docs framework for Vue. Its pages are Markdown with the template syntax of Vue, not MDX. The APIs of Vuesho may differ from your training data, so read its docs for the task at hand:

- Writing pages: ${DOCS_URL}/markdown.md
- The config of the site: ${DOCS_URL}/config.md
- Customizing the UI: ${DOCS_URL}/theme.md
- Other tasks: ${DOCS_URL}/llms.txt lists every page.
`,
  };
  if (linter) {
    const { scripts: own, config } = LINTERS[linter];
    Object.assign(scripts, own);
    files[config[0]] = config[1];
  }

  const manifest = {
    name: packageName,
    private: true,
    type: "module",
    scripts,
    ...listDependencies(choices, linter),
  };
  files["package.json"] = `${JSON.stringify(manifest, null, 2)}\n`;

  return files;
}

/** The `tsconfig.json` of the Quick Start of the docs. */
const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "allowJs": true,
    "checkJs": true,
    "types": ["node", "vite/client"]
  },
  "include": ["*.ts", "src", "content"],
  "vueCompilerOptions": {
    "vitePressExtensions": [".md"],
    "plugins": ["vuesho/type-check"],
    "checkUnknownProps": true,
    "checkUnknownComponents": true,
    "dataAttributes": ["data-*"]
  }
}
`;
// The config of create-fumadocs-app for Vue. Biome leaves the pages as they are written: its formatter of Markdown
// doesn't know the template syntax of Vue, and adds a blank line at the start of the frontmatter. Its full support of
// HTML reads the templates of Vue files, so an import that only a template uses isn't unused, and a custom page is
// named by its URL, like `index.vue`, not with two words.
const BIOME_CONFIG = `{
  "$schema": "./node_modules/@biomejs/biome/configuration_schema.json",
  "vcs": {
    "enabled": true,
    "clientKind": "git",
    "useIgnoreFile": true
  },
  "files": {
    "ignoreUnknown": true,
    "includes": ["**", "!node_modules", "!.output"]
  },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2
  },
  "markdown": {
    "formatter": {
      "enabled": false
    }
  },
  "html": {
    "experimentalFullSupportEnabled": true
  },
  "linter": {
    "enabled": true,
    "domains": {
      "vue": "recommended"
    }
  },
  "overrides": [
    {
      "includes": ["src/pages/**"],
      "linter": {
        "rules": {
          "style": {
            "useVueMultiWordComponentNames": "off"
          }
        }
      }
    }
  ],
  "assist": {
    "actions": {
      "source": {
        "organizeImports": "on"
      }
    }
  }
}
`;

const OXLINT_CONFIG = `{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["typescript", "vue", "import"],
  "env": {
    "builtin": true
  },
  "ignorePatterns": ["node_modules/", ".output/"]
}
`;

/** The linters of a new project, with their scripts and their config. */
const LINTERS = {
  biome: {
    package: "@biomejs/biome",
    scripts: { lint: "biome check", format: "biome format --write" },
    config: ["biome.json", BIOME_CONFIG],
  },
  oxlint: {
    package: "oxlint",
    scripts: { lint: "oxlint" },
    config: [".oxlintrc.json", OXLINT_CONFIG],
  },
} as const;
export const linters = Object.keys(LINTERS) as Linter[];
