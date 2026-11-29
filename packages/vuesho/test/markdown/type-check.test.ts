import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import * as dom from "@vue/compiler-dom";
import * as core from "@vue/language-core";
import type { VueLanguagePlugin, VueLanguagePluginReturn } from "@vue/language-core";
import ts from "typescript";
import { afterAll, expect, test } from "vitest";
import type { ComponentSource } from "../../src/markdown/page-components";
import { markdownPlugin } from "../../src/markdown/site";
import * as entry from "../../src/markdown/type-check";
import { createProject, writeProject } from "@vuesho/testing/project";

const pkg = path.resolve(import.meta.dirname, "../..");

/** The built-in components of the pages, as `vuesho prepare` writes them. */
const BUILT_INS: Record<string, ComponentSource> = Object.fromEntries(
  Object.keys(markdownPlugin().components!).map((name) => [
    name,
    { from: "vuesho/components", export: name },
  ]),
);

/** The file that `vuesho prepare` writes for a site with the built-in components only. */
const PREPARED = { "node_modules/.vuesho/page-components.json": JSON.stringify(BUILT_INS) };

/** Writes that file for a project, with the components of its pages. */
const writePrepared = (root: string, components: Record<string, ComponentSource>) =>
  writeFile(
    path.join(root, "node_modules/.vuesho/page-components.json"),
    JSON.stringify(components),
  );

const createPlugin = (root: string) =>
  (entry["module.exports"] as VueLanguagePlugin)({
    modules: { typescript: ts, "@vue/compiler-dom": dom, "@vue/language-core": core },
    compilerOptions: { configFilePath: path.join(root, "tsconfig.json") },
    vueCompilerOptions: core.getDefaultCompilerOptions(),
    config: {},
  }) as VueLanguagePluginReturn[];

const readerRoot = await createProject(PREPARED);
afterAll(() => rm(readerRoot, { recursive: true, force: true }));
const [reader] = createPlugin(readerRoot);
const sfcOf = (text: string) => reader!.parseSFC2!("/site/content/page.md", "markdown", text)!;

/** `text` with only `pieces` kept, each where `text` next has it after the one before, and `{ skip }` passed over. */
function kept(text: string, pieces: (string | { skip: string })[]) {
  const out = text.replace(/[^\r\n]/g, " ").split("");
  let from = 0;
  for (const piece of pieces) {
    const own = typeof piece === "string" ? piece : piece.skip;
    const at = text.indexOf(own, from);
    expect(at, own).toBeGreaterThanOrEqual(0);
    if (typeof piece === "string") out.splice(at, own.length, ...own.split(""));
    from = at + own.length;
  }
  return out.join("");
}

test("the template of a page has its tags and `{{ }}` of Vue at their places, and its text and code are blank", () => {
  const text = `---
title: "{{ frontmatter }}"
---

# Install {{ name }}

> <Callout
>   type="warn">
> Quoted {{ quoted }}
> </Callout>

<Callout type="warn" title="Careful">
  Run \`{{ code }}\` and \\{{ escaped }}, or write \\<Tag> and <https://example.com/{{x}}>.
</Callout>

| \`{{ cell }}\` | {{ cell }} |
| - | - |
| \\| | <Badge :n="1" /> |

<!-- a comment -->

\`\`\`\`md
\`\`\`vue
<Callout tpye="fenced">{{ fenced }}</Callout>
\`\`\`
\`\`\`\`

    {{ indented }}

~~~
{{ tilde }}
~~~

![<Image /> {{ alt }}](/a.png)
`;
  const { template } = sfcOf(text).descriptor;
  expect(template?.content).toBe(
    kept(text, [
      "{{ name }}",
      "<Callout",
      'type="warn">',
      "{{ quoted }}",
      "</Callout>",
      '<Callout type="warn" title="Careful">',
      "</Callout>",
      { skip: "`{{ cell }}`" },
      "{{ cell }}",
      '<Badge :n="1" />',
      "<!-- a comment -->",
    ]),
  );
  expect(template?.loc.start.offset).toBe(0);
});

test("a cell's `\\|` and an inline note's later line keep their tags at their places", () => {
  const text = `| A | B |
| - | - |
| <Badge title="a \\| b" n="1" /> | {{ a \\|\\| b }} |

Text^[first line
with <Badge n="2" />]
`;
  // markdown-it reads `\|` in a cell as `|`, which the template has, with the rest of the span blank.
  const lines = sfcOf(text).descriptor.template!.content.split("\n");
  expect(lines[2]).toBe('  <Badge title="a | b" n="1" />    {{ a || b }}    ');
  expect(lines[5]).toBe('     <Badge n="2" /> ');
});

test("an include of a `.md` file is the file's component, and one of another file, `.mdx` too, stays code", () => {
  const { template } = sfcOf(
    "<include>./a.md</include>\n\n<include>./b.mdx</include>\n",
  ).descriptor;
  // The text between the tags is blank, as all the text of the page.
  expect(template!.content.trim()).toBe(
    `<Inc0000>${" ".repeat(6)}</Inc0000>\n\n<include>${" ".repeat(7)}</include>`,
  );
});

test("the blocks of a page are at their places, with the line endings of the file", () => {
  const text = [
    "# Hi",
    "",
    '<Badge :n="1" />',
    "",
    '<script setup lang="ts">',
    "const n = 1;",
    "</script>",
    "",
    "<style module>",
    ".a { color: red; }",
    "</style>",
    "",
  ].join("\r\n");
  const { descriptor } = sfcOf(text);
  expect(descriptor.template?.content).toBe(kept(text, ['<Badge :n="1" />']));
  const { scriptSetup, styles } = descriptor;
  expect(scriptSetup?.lang).toBe("ts");
  expect(text.slice(scriptSetup!.loc.start.offset, scriptSetup!.loc.end.offset)).toBe(
    "\r\nconst n = 1;\r\n",
  );
  expect(scriptSetup?.content).toBe("\r\nconst n = 1;\r\n");
  expect(styles[0]?.content).toBe("\r\n.a { color: red; }\r\n");
  expect(text.slice(styles[0]!.loc.start.offset, styles[0]!.loc.end.offset)).toBe(
    styles[0]!.content,
  );
});

/** The `tsconfig.json` of a site that checks its pages, as the docs give it, with the entry of the plugin. */
const tsconfig = (options: object = {}, vueOptions: object = {}, include = ["src", "content"]) =>
  JSON.stringify({
    compilerOptions: {
      target: "ES2023",
      module: "ESNext",
      moduleResolution: "Bundler",
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      allowJs: true,
      checkJs: true,
      types: [],
    },
    include,
    vueCompilerOptions: {
      vitePressExtensions: [".md"],
      plugins: [{ name: "vuesho/type-check", ...options }],
      checkUnknownProps: true,
      checkUnknownComponents: true,
      dataAttributes: ["data-*"],
      ...vueOptions,
    },
  });

/** The errors of `vue-tsc` on a project, by their places. */
/** The errors of `vue-tsc` on a project, run from `cwd`, each at its file from the project. */
function typeErrors(project: string, cwd = project) {
  expect(existsSync(path.join(pkg, "dist/type-check.js")), "build the package first").toBe(true);
  const vueTsc = path.join(pkg, "node_modules/vue-tsc/bin/vue-tsc.js");
  const result = spawnSync(process.execPath, [vueTsc, "--noEmit", "-p", project], {
    cwd,
    encoding: "utf8",
  });
  const log = result.stdout + result.stderr;
  const errors = [...log.matchAll(/^(\S+)\((\d+),(\d+)\): error (TS\d+)/gm)].map(
    ([, file, line, column, code]) =>
      `${path.relative(project, path.resolve(cwd, file!)).split(path.sep).join("/")}:${line}:${column} ${code}`,
  );
  return { errors: errors.sort(), log };
}

/** A page that reads a param it doesn't have. */
const PAGE = `<script setup lang="ts">
import { usePage } from "vuesho/client";

const page = usePage();
const name: unknown = page.value.kind === "custom" ? page.value.params.name : undefined;
</script>
`;

/** The site's components: the built-ins, and `Badge` of its folder. */
const siteComponents = (root: string) => ({
  ...BUILT_INS,
  Badge: { from: path.join(root, "src/components/content/Badge.vue"), export: "default" },
});

const BADGE = `<script setup lang="ts">
defineProps<{ count: number }>();
</script>

<template><span>{{ count }}</span></template>
`;

test(
  "`vue-tsc` reports a wrong prop of a page and of an include at its place, reads the page as Vuesho reads it, and gives it its params",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      ...PREPARED,
      // Unknown components are errors too, so a tag the compiler reads as an element must not be one.
      "tsconfig.json": tsconfig(
        { markdownItPlugins: ["./plugins/math.mjs#math"] },
        { checkUnknownComponents: true },
      ),
      // A plugin of markdown-it of the site, whose `$…$` holds math, where `{{` isn't Vue.
      "plugins/math.mjs": `export function math(md) {
  md.inline.ruler.before("escape", "math", (state, silent) => {
    const end = state.src.indexOf("$", state.pos + 1);
    if (state.src[state.pos] !== "$" || end < 0) return false;
    if (!silent) state.push("math_inline", "", 0).content = state.src.slice(state.pos + 1, end);
    state.pos = end + 1;
    return true;
  });
}
`,
      "src/components/content/Badge.vue": BADGE,
      // A \`.vue\` file keeps Vue's resolution, where a hyphenated tag is a component, and gets no component of the
      // pages without an import.
      "src/Widget.vue": `<template><x-widget /><Callout /></template>\n`,
      "content/index.md": `# Callouts

<Callout tpye="warn">A misspelled prop.</Callout>

| Type | Callout |
| - | - |
| \`danger\` | <Callout type="danger" /> |
| \\| | <Callout title="a \\| b" tpye="after a pipe" /> |

\`<Callout tpye="code" />\` and \\{{ escaped }} are text, and $\\frac{{a}}{b}$ is math.

<callout tpye="an element"></callout> and <x-widget foo="1"></x-widget> are elements.

<include>./_part.md</include>

<auto-files dir="../src" pattern="**/*.ts" pattern="!**/*.test.ts" default-open-all />

<Steps data-testid="steps"></Steps>

<Badge :count="'1'" />

A note^[on two lines,
with <Callout tpye="note" />]

\`\`\`vue
<Callout tpye="a code block" />
\`\`\`
`,
      // The documented forms of a page of a path param.
      "content/[framework]/deploy.md": `## Deploy on {{ framework }}

<template v-if="framework === 'astro'">

Add an adapter.

</template>

<script>
export const frontmatter = ({ framework }) => ({ description: framework.toUpperCase() });
</script>

<script setup>
const upper = framework.toUpperCase();
</script>
`,
      // Params declared by their values, in the props and in the function of `frontmatter`.
      "content/[framework]/typed.md": `<template v-if="framework === 'netlfy'">Netlify</template>

<script lang="ts">
const names = { vercel: "Vercel", netlify: "Netlify" };

export const frontmatter = ({ framework }: { framework: keyof typeof names }) => ({
  title: names[framework],
});
</script>

<script setup lang="ts">
defineProps<{ framework: "vercel" | "netlify" }>();
</script>
`,
      // A component that the components of the pages lack, which the build leaves to the type check.
      "content/unknown.md": '<Calout type="warn">Text.</Calout>\n',
      "content/script.md": `<Callout :type="kind" />

<script setup>
const kind = "danger";
</script>
`,
      "content/_part.md": "Part.\n",
      // An included file reads the props it declares, and only those, and an include gives them with their types.
      "content/_greeting.md": `<script setup lang="ts">
defineProps<{ name: string }>();
</script>

Hello {{ name.toUpperCase() }} and {{ nmae }}.
`,
      "content/includes.md": `<include name="Vue">./_greeting.md</include>

<include :name="1">./_greeting.md#hello{1,2}</include>

<include name="Vue" nmae="Vue">./_greeting.md</include>

<include cwd meta='title="a"'>content/_greeting.md</include>

<include lang="ts" :anything="1">./_part.md</include>
`,
    });
    await writePrepared(root, siteComponents(root));
    // Run from another folder, as an editor opened at the root of a monorepo runs it: an include with `cwd` is still
    // from the project root.
    const { errors, log } = typeErrors(root, path.dirname(root));
    expect(errors, log).toEqual([
      "content/[framework]/typed.md:1:17 TS2367",
      "content/_greeting.md:5:39 TS2339",
      "content/includes.md:3:11 TS2322",
      "content/includes.md:5:21 TS2353",
      "content/includes.md:7:2 TS2345",
      "content/index.md:20:9 TS2322",
      "content/index.md:23:15 TS2353",
      "content/index.md:3:10 TS2353",
      "content/index.md:7:23 TS2322",
      "content/index.md:8:31 TS2353",
      "content/script.md:1:11 TS2322",
      "content/unknown.md:1:2 TS2339",
      "src/Widget.vue:1:12 TS2339",
      "src/Widget.vue:1:24 TS2339",
    ]);
  },
);

test("the type check doesn't start without the file of `vuesho prepare`", async () => {
  const missing = await writeProject({});
  expect(() => createPlugin(missing)).toThrow(
    "`vuesho/type-check` reads the components of the pages from node_modules/.vuesho/page-components.json, which isn't written yet: run `vuesho prepare` before the check, like `vuesho prepare && vue-tsc --noEmit`.",
  );
});

test(
  "`vue-tsc` types the params of a custom page by the path of its file, in `definePage()` and `usePage()`",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      ...PREPARED,
      "tsconfig.json": tsconfig(),
      "src/pages/blog/[slug].vue": `<script setup lang="ts">
import { definePage, usePage as current } from "vuesho/client";

definePage({
  staticParams: [{ slug: "a" }, { slug: ["b"] }],
  data: ({ params }) => ({ title: params.slug.toUpperCase() + params.slgu }),
});

const page = current();
const slug: string = page.value.kind === "custom" ? page.value.params.slug : "";
const route: "/blog/[slug]" = page.value.kind === "custom" ? page.value.route : "/blog/[slug]";
</script>

<template>
  <h1 v-if="page.kind === 'custom'">{{ page.params.slug }} {{ page.params.tag }} {{ slug }} {{ route }}</h1>
</template>
`,
      // A type argument of the site keeps its place.
      "src/pages/docs/[...path].vue": `<script setup lang="ts">
import { definePage } from "vuesho/client";
import type { Site } from "vuesho/config";

definePage<Site>({
  staticParams: [{ path: [] }, { path: "a" }],
  props: ({ params }) => ({ path: params.path.join("/"), upper: params.path.toUpperCase() }),
});
</script>
`,
      "src/pages/[pkg]-v[version].vue": `<script setup>
import { definePage, usePage } from "vuesho/client";

definePage({
  data: ({ params }) => ({ title: params.pkg + params.version + params.name }),
});

const page = usePage();
</script>

<template>
  <h1 v-if="page.kind === 'custom'">{{ page.params.pkg }} {{ page.params.vesrion }}</h1>
</template>
`,
      // A file that is no page reads any params.
      "src/pages/_parts/Title.vue": `<script setup lang="ts">
import { usePage } from "vuesho/client";

const page = usePage();
</script>

<template>
  <h1 v-if="page.kind === 'custom'">{{ page.params.anything }}</h1>
</template>
`,
    });
    const { errors, log } = typeErrors(root);
    expect(errors, log).toEqual([
      // A JavaScript page: an unknown param, in `definePage()` and in the template.
      "src/pages/[pkg]-v[version].vue:12:74 TS2551",
      "src/pages/[pkg]-v[version].vue:5:72 TS2339",
      // The template reads an unknown param, `staticParams` gives a list to `[slug]`, and `data` reads a typo.
      "src/pages/blog/[slug].vue:15:75 TS2339",
      "src/pages/blog/[slug].vue:5:35 TS2322",
      "src/pages/blog/[slug].vue:6:70 TS2339",
      // `[...path]` is a list, in `staticParams` and in `props`.
      "src/pages/docs/[...path].vue:6:34 TS2322",
      "src/pages/docs/[...path].vue:7:77 TS2339",
    ]);
  },
);

test(
  "`vue-tsc` types the params of a page of `src/pages`, beside `tsconfig.json`, and a file elsewhere reads any",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      ...PREPARED,
      "tsconfig.json": tsconfig({}, {}, ["src", "app"]),
      "src/pages/[id].vue": PAGE,
      // Not a custom page, so a file with params reads any.
      "app/pages/[id].vue": PAGE,
    });
    const { errors, log } = typeErrors(root);
    expect(errors, log).toEqual(["src/pages/[id].vue:5:72 TS2339"]);
  },
);
