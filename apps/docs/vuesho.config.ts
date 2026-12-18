import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { transformerRemoveNotationEscape } from "@shikijs/transformers";
import { asyncapiPlugin, createAsyncAPI } from "@vuesho/asyncapi";
import { changelogPlugin } from "@vuesho/changelog";
import { epubPlugin } from "@vuesho/epub";
import { fluxPlugin } from "@vuesho/flux";
import { createGraphQL, graphqlPlugin } from "@vuesho/graphql";
import { graphViewPlugin } from "@vuesho/graph-view";
import { createOpenAPI, openapiPlugin } from "@vuesho/openapi";
import { createPython, pythonPlugin } from "@vuesho/python";
import { storyPlugin } from "@vuesho/story";
import { twoslashPlugin } from "@vuesho/twoslash";
import { autoTypeTablePlugin, generatorFileCache, createGenerator } from "@vuesho/typescript";
import { createSite, recommendedPreset } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";
import { filesPlugin, stepsPlugin } from "vuesho/markdown";
import { ogImagePlugin } from "vuesho/og";
import { ts2jsPlugin } from "vuesho/ts2js";
import archivo from "@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2?url";
import martianMono from "@fontsource-variable/martian-mono/files/martian-mono-latin-wdth-normal.woff2?url";
import { ArrowLeft, Braces, Code, FileJson, Radio } from "@lucide/vue";
import { h } from "vue";
import { graphqlEndpointPlugin } from "./graphql/endpoint";
import { dark, light } from "./src/code-theme";
import { Mark } from "./src/logo";

const docs = defineDocs({ docs: { files: ["**/*.md", "!changelog/**"] } });
const changelog = defineCollections({ type: "doc", dir: "content/changelog" });
const openapi = createOpenAPI({ input: ["openapi/httpbin.yaml"] });
const graphql = createGraphQL({
  input: ["graphql/store.graphql"],
  examples: ["graphql/examples.graphql"],
  playground: { url: "/api/graphql", subscriptionUrl: "/api/graphql" },
});
const asyncapi = createAsyncAPI({ input: ["asyncapi/scalar-galaxy.yaml"] });
const python = createPython({ file: "python/dotenv.json", groupBy: "none" });

const imageFonts = [
  ["Newsreader", 300, "@fontsource/newsreader/files/newsreader-latin-300-normal.woff"],
  ["Newsreader", 400, "@fontsource/newsreader/files/newsreader-latin-400-normal.woff"],
  [
    "Playfair Display",
    900,
    "@fontsource/playfair-display/files/playfair-display-latin-900-normal.woff",
  ],
] as const;
const require = createRequire(import.meta.url);

const maxTypeLength = 32;
const maxSignatureLength = 56;

export default createSite(
  {
    docs: docs.toSource(),
    openapi: openapi.staticSource({
      baseDir: "api-docs/openapi/example",
      meta: true,
    }),
    graphql: graphql.staticSource({
      baseDir: "api-docs/graphql/example",
      meta: { folderStyle: "separator" },
      includeTypes: true,
    }),
    asyncapi: asyncapi.staticSource({
      baseDir: "api-docs/asyncapi/example",
      groupBy: "tag",
      meta: { folderStyle: "separator" },
    }),
    changelog: changelog.toSource({ baseDir: "changelog" }),
    python: python.staticSource({ baseDir: "api-docs/python/example" }),
  },
  {
    pageTree: {
      transformers: [
        {
          folder(node, folderPath) {
            const example = {
              "api-docs/openapi/example": { name: "OpenAPI", icon: FileJson },
              "api-docs/graphql/example": { name: "GraphQL", icon: Braces },
              "api-docs/asyncapi/example": { name: "AsyncAPI", icon: Radio },
              "api-docs/python/example": { name: "Python", icon: Code },
            }[folderPath];
            if (!example) return node;
            const guide = {
              type: "page" as const,
              name: `The ${example.name} guide`,
              url: `/${folderPath.slice(0, -"/example".length)}`,
              icon: ArrowLeft,
            };
            return {
              ...node,
              root: true,
              name: example.name,
              icon: example.icon,
              children: [guide, ...node.children],
            };
          },
        },
      ],
    },
  },
)
  .plugins(
    twoslashPlugin(),
    autoTypeTablePlugin({
      generator: createGenerator({ cache: generatorFileCache() }),
      typeSimplifier: {
        override({ type, checker, location }) {
          const text = checker.typeToString(type, location).replace(/ \| undefined$/, "");
          const maxLength = text.includes("=>") ? maxSignatureLength : maxTypeLength;
          if (text.length <= maxLength) return text;
        },
      },
    }),
    ts2jsPlugin(),
    storyPlugin(),
    openapiPlugin(),
    graphqlPlugin(),
    graphqlEndpointPlugin(),
    asyncapiPlugin(),
    changelogPlugin({ source: "changelog" }),
    pythonPlugin(),
    graphViewPlugin(),
    fluxPlugin(),
    epubPlugin({ author: "Fuma Nama" }),
    ogImagePlugin({
      options: async () => ({
        fonts: await Promise.all(
          imageFonts.map(async ([name, weight, file]) => ({
            name,
            weight,
            data: await readFile(require.resolve(file)),
          })),
        ),
      }),
    }),
    // The images are rendered on the server too, which reads the fonts with `require.resolve()`, which Nitro can't trace.
    {
      name: "docs:fonts",
      nitro: { traceDeps: ["@fontsource/newsreader*", "@fontsource/playfair-display*"] },
    },
    recommendedPreset(),
    stepsPlugin(),
    filesPlugin(),
  )
  .config({
    site: {
      name: "Vuesho",
      description: "A docs framework for Vue: your Markdown as a fast docs site, on Vite.",
      baseUrl: "https://vuesho.dev",
      git: { user: "fuma-nama", repo: "vuesho", branch: "dev", dir: "apps/docs" },
    },
    head: ({ path }) => [
      { tag: "link", attrs: { rel: "icon", href: "/favicon.ico", sizes: "16x16 32x32 48x48" } },
      { tag: "link", attrs: { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" } },
      { tag: "link", attrs: { rel: "apple-touch-icon", href: "/apple-touch-icon.png" } },
      ...(path === "/"
        ? [
            { tag: "title", content: "Vuesho: a docs framework for Vue" },
            ...[archivo, martianMono].map((href) => ({
              tag: "link",
              attrs: { rel: "preload", href, as: "font", type: "font/woff2", crossorigin: "" },
            })),
          ]
        : []),
    ],
    markdown: {
      highlight: {
        themes: { light, dark },
        transformers: [transformerRemoveNotationEscape()],
      },
    },
    ui: {
      layoutProps: {
        nav: {
          title: h(
            "span",
            {
              class:
                "inline-flex items-center gap-1.5 font-['Playfair_Display'] text-[1.1875rem] font-black text-(--logo-ink)",
            },
            [h(Mark, { size: 26 }), "Vuesho"],
          ),
        },
      },
    },
  });
