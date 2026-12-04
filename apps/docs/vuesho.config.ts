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
import {
  autoTypeTablePlugin,
  generatorFileCache,
  createGenerator,
  ts2jsPlugin,
} from "@vuesho/typescript";
import { createSite, recommendedPreset } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";
import { lucideIconsPlugin } from "vuesho/lucide-icons";
import { filesPlugin, stepsPlugin } from "vuesho/markdown";
import { ogImagePlugin } from "vuesho/og";
import { ArrowLeft, Braces, Code, FileJson, Radio } from "@lucide/vue";
import { h } from "vue";
import { graphqlEndpointPlugin } from "./graphql/endpoint";
import { dark, light } from "./src/code-theme";
import { Mark } from "./src/logo";

const docs = defineDocs({ docs: { files: ["**/*.md", "!changelog/**"] } });
// The release notes that `changelogPages()` of `scripts/tegami.mts` writes when Tegami applies a draft.
const changelog = defineCollections({ type: "doc", dir: "content/changelog" });
// The example OpenAPI page has a few endpoints of httpbin, which answers the requests of the playground.
const openapi = createOpenAPI({ input: ["openapi/httpbin.yaml"] });
// The example GraphQL schema is a store, whose playground sends the operations to a mock endpoint of these docs, which
// streams the events of subscriptions with Server-Sent Events.
const graphql = createGraphQL({
  input: ["graphql/store.graphql"],
  examples: ["graphql/examples.graphql"],
  playground: { url: "/api/graphql", subscriptionUrl: "/api/graphql" },
});
// The example AsyncAPI pages are the events of the Scalar Galaxy, the example of Fumadocs, on WebSocket, Kafka and MQTT.
const asyncapi = createAsyncAPI({ input: ["asyncapi/scalar-galaxy.yaml"] });
// The example Python package is python-dotenv, whose JSON `python/generate.ts` writes.
const python = createPython({ file: "python/dotenv.json", groupBy: "none" });

/**
 * The fonts of the template of the images, `src/OGImage.vue`: Newsreader for the page and Playfair Display for the
 * wordmark, read from the files their packages export.
 */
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

// The `icon` of a page or a folder is the name of an icon of `@lucide/vue`.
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
    // The example pages of the API docs come from their sources with generated meta files, so their folders get a
    // name and an icon here. Each folder is a root, whose sidebar shows only while one of its pages is open.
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
            // The first item leads back to the guide of the integration.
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
    lucideIconsPlugin(),
    // The types of the code blocks marked `twoslash`, in popups.
    twoslashPlugin(),
    autoTypeTablePlugin({
      // The tables are kept across builds, each until a file it read changes.
      generator: createGenerator({ cache: generatorFileCache() }),
      typeSimplifier: {
        // A short type, or the signature of a short function, says more than the `union`, `object` or `function`
        // that the generator writes by default.
        override({ type, checker, location }) {
          const text = checker.typeToString(type, location).replace(/ \| undefined$/, "");
          if (text.length <= (text.includes("=>") ? 56 : 32)) return text;
        },
      },
    }),
    ts2jsPlugin(),
    // The live previews of components on the page of stories.
    storyPlugin(),
    openapiPlugin(),
    graphqlPlugin(),
    graphqlEndpointPlugin(),
    asyncapiPlugin(),
    changelogPlugin({ source: "changelog" }),
    pythonPlugin(),
    // The graph of these pages, on the page of the graph view.
    graphViewPlugin(),
    // The classes of the flux layout, which the preview of the layouts shows.
    fluxPlugin(),
    // These docs as a book, at `/docs.epub`.
    epubPlugin({ author: "Fuma Nama" }),
    // The fonts are read once, for the first image.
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
    // A server renders the images too, so its output gets the packages of the fonts.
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
      // The .ico is for the clients that read no SVG, like feed readers.
      { tag: "link", attrs: { rel: "icon", href: "/favicon.ico", sizes: "16x16 32x32 48x48" } },
      { tag: "link", attrs: { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" } },
      { tag: "link", attrs: { rel: "apple-touch-icon", href: "/apple-touch-icon.png" } },
      // The home page is titled by what Vuesho is, in place of "Getting Started".
      ...(path === "/" ? [{ tag: "title", content: "Vuesho: a docs framework for Vue" }] : []),
    ],
    markdown: {
      highlight: {
        themes: { light, dark },
        // A sample of a notation writes it as `[\!code highlight]`, which renders as `[!code highlight]` without
        // highlighting its line.
        transformers: [transformerRemoveNotationEscape()],
      },
    },
    ui: {
      layoutProps: {
        nav: {
          // The mark and the wordmark, in Playfair Display Black and the ink of the mark.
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
