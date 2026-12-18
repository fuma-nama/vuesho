import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { VueFormatResult } from "@vue/content-mapper";
import { API } from "typescript/sync";
import { expect, test } from "vitest";
import {
  generatePageComponentTypes,
  type ComponentSource,
} from "../../src/markdown/page-components";
import { markdownPlugin } from "../../src/markdown/site";
import { ir } from "../../src/markdown/type-check";
import { writeProject } from "@vuesho/testing/project";

const pkg = path.resolve(import.meta.dirname, "../..");

const BUILT_INS: [string, ComponentSource][] = Object.keys(markdownPlugin().components!).map(
  (name) => [name, { from: "vuesho/components", export: name }],
);

const PREPARED = {
  "node_modules/.vuesho/page-components.d.ts": generatePageComponentTypes(new Map(BUILT_INS)),
};

const writePrepared = (root: string, components: [string, ComponentSource][]) =>
  writeFile(
    path.join(root, "node_modules/.vuesho/page-components.d.ts"),
    generatePageComponentTypes(new Map(components)),
  );

const { formats } = ir({ config: {}, vueCompilerOptions: { format: "vuesho" } as never });
const read = (text: string) => formats!.vuesho!.parse("/site/content/page.md", text)!;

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
  const { template } = read(text);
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
  expect(template?.offset).toBe(0);
});

test("a cell's `\\|` and an inline note's later line keep their tags at their places", () => {
  const text = `| A | B |
| - | - |
| <Badge title="a \\| b" n="1" /> | {{ a \\|\\| b }} |

Text^[first line
with <Badge n="2" />]
`;
  const lines = read(text).template!.content.split("\n");
  expect(lines[2]).toBe('  <Badge title="a | b" n="1" />    {{ a || b }}    ');
  expect(lines[5]).toBe('     <Badge n="2" /> ');
});

test("an include keeps its tag and its props, and its own options are blank", () => {
  const { template } = read(`<include cwd name="Vue" meta='title="a"'>./a.md</include>\n`);
  expect(template!.content.trim()).toBe(
    `<include     name="Vue"${" ".repeat(17)}>${" ".repeat(6)}</include>`,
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
  const { template, scriptSetup, styles } = read(text);
  expect(template?.content).toBe(kept(text, ['<Badge :n="1" />']));
  expect(scriptSetup?.lang).toBe("ts");
  const at = (block: VueFormatResult["styles"][number] | undefined) =>
    text.slice(block!.offset, block!.offset + block!.content.length);
  expect(scriptSetup?.content).toBe("\r\nconst n = 1;\r\n");
  expect(at(scriptSetup)).toBe(scriptSetup?.content);
  expect(styles[0]?.content).toBe("\r\n.a { color: red; }\r\n");
  expect(at(styles[0])).toBe(styles[0]?.content);
});

const tsconfig = (options: object = {}, include = ["src", "content"], pages: object = {}) =>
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
    contentMappers: [
      { package: "@vue/content-mapper", options: { plugins: ["vuesho/type-check"] } },
      {
        package: "@vue/content-mapper",
        extensions: [".md"],
        options: {
          format: "vuesho",
          lib: "vuesho/type-check/vue",
          plugins: [{ name: "vuesho/type-check", ...options }],
          ...pages,
        },
      },
    ],
  });

const writeSite = (files: Record<string, string>) =>
  writeProject(files, undefined, ["@vue/content-mapper", "typescript"]);

function typeErrors(root: string) {
  expect(existsSync(path.join(pkg, "dist/type-check.js")), "build the package first").toBe(true);
  const api = new API({ cwd: root, runExternalCode: true });
  try {
    const tsconfig = path.join(root, "tsconfig.json");
    const { program } = api
      .createSnapshot({ openProjects: [tsconfig] })
      .getConfiguredProject(tsconfig)!;
    const diagnostics = [
      ...program.getConfigFileParsingDiagnostics(),
      ...program.getSyntacticDiagnostics(),
      ...program.getSemanticDiagnostics(),
    ];
    const errors = diagnostics.map(({ fileName, startPosition, code, text }) => ({
      at: `${path
        .relative(root, fileName ?? root)
        .split(path.sep)
        .join(
          "/",
        )}:${(startPosition?.line ?? -1) + 1}:${(startPosition?.character ?? -1) + 1} TS${code}`,
      text,
    }));
    return {
      errors: errors.map(({ at }) => at).sort(),
      log: errors.map(({ at, text }) => `${at} ${text}`).join("\n"),
    };
  } finally {
    api.close();
  }
}

const PAGE = `<script setup lang="ts">
import { usePage } from "vuesho/client";

const page = usePage();
const name: unknown = page.value.kind === "custom" ? page.value.params.name : undefined;
</script>
`;

const siteComponents = (root: string): [string, ComponentSource][] => [
  ...BUILT_INS,
  ["Badge", { from: path.join(root, "src/components/content/Badge.vue"), export: "default" }],
];

const BADGE = `<script setup lang="ts">
defineProps<{ count: number }>();
</script>

<template><span>{{ count }}</span></template>
`;

test(
  "TypeScript reports a wrong prop of a page and of an include at its place, reads the page as Vuesho reads it, and gives it its params",
  { timeout: 120_000 },
  async () => {
    const root = await writeSite({
      ...PREPARED,
      "tsconfig.json": tsconfig({ markdownItPlugins: ["./plugins/math.mjs#math"] }),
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
      "content/[framework]/generic.md": `<script setup lang="ts" generic="T">
const upper = framework.toUpperCase() + framwork;
</script>
`,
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
      "content/unknown.md": '<Calout type="warn">Text.</Calout>\n',
      "content/element.md": '# Files\n\n<auto-files dir="../src" />\n',
      "content/script.md": `<Callout :type="kind" />

<script setup>
const kind = "danger";
</script>
`,
      "content/_part.md": "Part.\n",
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
      "content/js-include.md": `<script setup>
const name = "Vue";
</script>

<include :nmae="name">./_greeting.md</include>
`,
    });
    await writePrepared(root, siteComponents(root));
    const { errors, log } = typeErrors(root);
    expect(errors, log).toEqual([
      "content/[framework]/generic.md:2:41 TS2552",
      "content/[framework]/typed.md:1:17 TS2367",
      "content/_greeting.md:5:39 TS2339",
      "content/includes.md:3:2 TS2344",
      "content/includes.md:5:2 TS2344",
      "content/includes.md:7:2 TS2344",
      "content/index.md:20:9 TS2322",
      "content/index.md:23:15 TS2353",
      "content/index.md:3:10 TS2353",
      "content/index.md:7:23 TS2322",
      "content/index.md:8:31 TS2353",
      "content/js-include.md:5:2 TS2344",
      "content/script.md:1:11 TS2322",
      "content/unknown.md:1:2 TS2339",
      "src/Widget.vue:1:12 TS2339",
      "src/Widget.vue:1:24 TS2339",
    ]);
  },
);

test(
  "a page reports the file of `vuesho prepare` that isn't written yet, and the options its entry lacks",
  { timeout: 120_000 },
  async () => {
    const root = await writeSite({
      "tsconfig.json": tsconfig({}, ["content"], { lib: undefined }),
      "content/index.md": "# Hello\n",
    });
    const missing = await writeSite({
      "tsconfig.json": tsconfig(),
      "content/index.md": "# Hello\n",
      "content/typed.md": '<script setup lang="ts">\nconst a = 1;\n</script>\n\n# {{ a }}\n',
    });
    const { errors, log } = typeErrors(missing);
    expect(errors, log).toEqual(["content/index.md:1:1 TS1360", "content/typed.md:1:1 TS1360"]);
    expect(log).toContain("Run `vuesho prepare` before the type check");
    expect(typeErrors(root).log).toContain(
      "reads the components of the pages from `vuesho/type-check/vue` in the entry of `contentMappers` of the pages",
    );
  },
);

test(
  "TypeScript types the params of a custom page by the path of its file, in `definePage()` and `usePage()`",
  { timeout: 120_000 },
  async () => {
    const root = await writeSite({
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
      "src/pages/[pkg]-v[version].vue:12:74 TS2551",
      "src/pages/[pkg]-v[version].vue:5:72 TS2339",
      "src/pages/blog/[slug].vue:15:75 TS2339",
      "src/pages/blog/[slug].vue:5:35 TS2322",
      "src/pages/blog/[slug].vue:6:70 TS2339",
      "src/pages/docs/[...path].vue:6:34 TS2322",
      "src/pages/docs/[...path].vue:7:77 TS2339",
    ]);
  },
);

test(
  "TypeScript types the params of a page of `src/pages`, beside `tsconfig.json`, and a file elsewhere reads any",
  { timeout: 120_000 },
  async () => {
    const root = await writeSite({
      ...PREPARED,
      "tsconfig.json": tsconfig({}, ["src", "app"]),
      "src/pages/[id].vue": PAGE,
      "app/pages/[id].vue": PAGE,
    });
    const { errors, log } = typeErrors(root);
    expect(errors, log).toEqual(["src/pages/[id].vue:5:72 TS2339"]);
  },
);
