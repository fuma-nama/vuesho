import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { createSite } from "../../src/site/site";
import {
  checkNoDefinePage,
  hasServerImports,
  generatePageOptionsModule,
  stripDefinePage,
} from "../../src/custom-pages/define-page";
import { recommendedPreset } from "../../src/plugins/preset";
import type { CustomPageInput } from "../../src/routes/routes";
import { serve } from "@vuesho/testing/serve";

const file = "/site/src/pages/blog/[slug].vue";
const component = (source: string, name = file) => stripDefinePage(source, name)?.code;
const options = async (source: string, name = file, dev = false) =>
  (await generatePageOptionsModule(source, name, { dev })).code;

const page = `<script setup lang="ts">
import { ref } from "vue";
import { definePage, usePage } from "vuesho/client";
import { posts, type Post } from "../../server/posts";
import { titleOf } from "./_titles";
import Layout from "../../components/Layout.vue";

definePage({
  staticParams: () => posts.map((post: Post) => ({ slug: post.slug })),
  data: ({ params }) => ({ title: titleOf(params.slug) }),
});

const page = usePage();
const count = ref(0);
const label = titleOf("label");
</script>

<template>
  <Layout>
    <h1>{{ page.pageData.title }} {{ label }}</h1>
    <button @click="count++">{{ count }}</button>
  </Layout>
</template>
`;

test("the component has no call, no import of the macro, and no import only the call uses", () => {
  expect(component(page)).toBe(`<script setup lang="ts">
import { ref } from "vue";
import { usePage } from "vuesho/client";
import type { Post } from "../../server/posts";
import { titleOf } from "./_titles";
import Layout from "../../components/Layout.vue";



const page = usePage();
const count = ref(0);
const label = titleOf("label");
</script>

<template>
  <Layout>
    <h1>{{ page.pageData.title }} {{ label }}</h1>
    <button @click="count++">{{ count }}</button>
  </Layout>
</template>
`);
});

test("the options are a module of the argument and the imports it uses, without their types", async () => {
  const code = await options(page);
  expect(code).toContain(`import { posts } from "../../server/posts";`);
  expect(code).toContain(`import { titleOf } from "./_titles";`);
  expect(code).toContain("export default {");
  expect(code).toContain("posts.map((post) => ({ slug: post.slug }))");
  expect(code).not.toContain("Layout");
  expect(code).not.toContain("ref");
  expect(code).not.toContain("<template>");
  const plain = await options(`<script setup>
import { definePage } from "vuesho/client";
import { load, format } from "./_server";
definePage({ props: () => load() });
const text = format("a");
</script>
`);
  expect(plain).toContain(`import { load } from "./_server";`);
  expect(plain).not.toContain("format");
});

test("`props` leave the component with the call, and a type of the call and `defineProps` stays", async () => {
  const source = `<script setup lang="ts">
import { definePage } from "vuesho/client";
import { listPosts, type Post } from "../../server/posts";
import type app from "../../../vuesho.config";

definePage<typeof app>({
  data: { title: "Blog" },
  props: async (): Promise<{ posts: Post[] }> => ({ posts: await listPosts() }),
});
defineProps<{ posts: Post[] }>();
</script>
`;
  const own = component(source)!;
  expect(own).not.toContain("listPosts");
  expect(own).not.toContain("definePage");
  expect(own).toContain('import type { Post } from "../../server/posts";');
  expect(own).toContain('import type app from "../../../vuesho.config";');
  expect(own).toContain("defineProps<{ posts: Post[] }>();");

  const code = await options(source);
  expect(code).toContain('import { listPosts } from "../../server/posts";');
  expect(code).toContain("props: async () => ({ posts: await listPosts() })");
  expect(code).not.toContain("vuesho.config");
  expect(code).not.toContain("defineProps");
  expect(code).not.toContain("import * as");

  const dev = await options(source, file, true);
  expect(dev).toContain('import * as _vuesho_import0 from "../../server/posts";');
  expect(dev).toContain("const _vuesho_imports = [_vuesho_import0];");
  expect(dev).not.toContain("vuesho.config");
});

test("a page whose call has imports of its own is told apart, for the scan of dependencies", () => {
  expect(hasServerImports(page, file)).toBe(true);
  const shared = page
    .replace("import { posts, type Post }", "import { type Post }")
    .replace("posts.map((post: Post) => ({ slug: post.slug }))", "[{ slug: titleOf('a') }]");
  expect(hasServerImports(shared, file)).toBe(false);
  expect(hasServerImports(`<template><p>About</p></template>\n`, file)).toBe(false);
});

test("an import the template uses stays in the component", () => {
  const source = `<script setup>
import { definePage } from "vuesho/client";
import { posts } from "./_posts";
import PostList from "./_PostList.vue";
import MyCard from "./_Card.vue";
import vFocus from "./_focus";
import { names } from "./_names";
import { only } from "./_only";

definePage({ staticParams: [posts, PostList, MyCard, vFocus, names, only].map(String) });
</script>

<template>
  <post-list :items="posts" />
  <my-card v-for="name of names" :key="name" v-focus />
</template>
`;
  const code = component(source)!;
  for (const kept of ["./_posts", "./_PostList.vue", "./_Card.vue", "./_focus", "./_names"]) {
    expect(code).toContain(kept);
  }
  expect(code).not.toContain("./_only");
  expect(code).not.toContain("definePage");
});

test("an import stays when the rest of the file names it, whatever the syntax", () => {
  const kept = (rest: string, lang = "ts") =>
    component(`<script setup lang="${lang}">
import { definePage } from "vuesho/client";
import { name } from "./_name";
import { fooBar } from "./_foo";

definePage({ staticParams: [name, fooBar] });
${rest.includes("<template") ? "</script>" : `${rest}\n</script>`}
${rest.includes("<template") ? rest : "<template><p>Page</p></template>"}
`)!;
  expect(kept(`<template><Child :foo-bar /></template>`)).toContain("./_foo");
  expect(kept(`<template><p ref="name">Page</p></template>`)).toContain("./_name");
  expect(
    kept(`<template><p>Page</p></template>\n<style>p { color: v-bind(name); }</style>`),
  ).toContain("./_name");
  expect(
    kept(`<template lang="pug">\nul\n  li(v-for="each in name") {{ each }}\n</template>`),
  ).toContain("./_name");
  expect(kept("<template><p>${ name }</p></template>")).toContain("./_name");
  expect(kept(`enum Kind { A = name.length }`)).toContain("./_name");
  expect(kept(`defineProps<{ value: typeof name }>();`)).toContain("./_name");
  const code = kept(`const count = 1;`);
  expect(code).not.toContain("./_name");
  expect(code).not.toContain("./_foo");
});

test("a block in another file keeps every import", () => {
  const source = `<script setup>
import { definePage } from "vuesho/client";
import { posts } from "./_posts";

definePage({ staticParams: posts });
</script>

<template src="./_page.html"></template>
`;
  expect(component(source)).toContain(`import { posts } from "./_posts";`);
});

test("a declaration loses the specifiers only the call uses", () => {
  const source = `<script setup lang="ts">
import { definePage as page, Link, type PageData } from "vuesho/client";
import load, { cache, slugs } from "./_data";
import * as all from "./_all";

page({ staticParams: () => load(slugs, all), data: { title: "Posts" } satisfies Partial<PageData> });
cache.clear();
</script>

<template><Link href="/">Home</Link></template>
`;
  const code = component(source)!;
  expect(code).toContain(`import { Link, type PageData } from "vuesho/client";`);
  expect(code).toContain(`import { cache } from "./_data";`);
  expect(code).not.toContain("./_all");
  expect(code).not.toContain("page(");
});

test("a page with `<script>` and `<script setup>` reads the imports of both", async () => {
  const source = `<script lang="ts">
import { slugs } from "./_data";
export const shared = 1;
</script>

<script setup lang="ts">
import { definePage } from "vuesho/client";

definePage({ staticParams: slugs });
</script>

<template><p>Post</p></template>
`;
  const code = await options(source);
  expect(code).toContain(`import { slugs } from "./_data";`);
  expect(code).toContain("export default { staticParams: slugs }");
  expect(component(source)).not.toContain("./_data");
});

test("a page with a plain `<script>` calls the macro at its top level", async () => {
  const source = `<script>
import { definePage } from "vuesho/client";

definePage({ lang: "en", data: { title: "About" } });

export default { name: "About" };
</script>

<template><p>About</p></template>
`;
  expect((await options(source)).split("\n").filter(Boolean)).toEqual([
    `export default { lang: "en", data: { title: "About" } };`,
    "const _vuesho_imports = [];",
    "export { _vuesho_imports as imports };",
  ]);
  expect(component(source)).not.toContain("definePage");
});

test("a page without the macro is left as written, with no options", async () => {
  const source = `<script setup>\nconst definePage = 1;\n</script>\n<template><p>{{ definePage }}</p></template>\n`;
  expect(component(source)).toBeUndefined();
  expect(await options(source)).toBe("export default undefined;\nexport const imports = [];\n");
  expect(component(`<template><p>About</p></template>\n`)).toBeUndefined();
});

test("the options of a page map to its call, and options written without a call map to no line of the page", async () => {
  const mapOf = async (source: string) =>
    (await generatePageOptionsModule(source, file, { dev: false })).map as {
      mappings: string;
      sources?: string[];
    };
  expect((await mapOf(page)).sources).toEqual([file]);
  expect(await mapOf(`<template><p>About</p></template>\n`)).toEqual({ mappings: "" });
  expect(
    await mapOf(`<script setup>\ndefineOptions({ markdown: () => "About" });\n</script>\n`),
  ).toEqual({ mappings: "" });
});

const setup = (code: string) =>
  `<script setup lang="ts">\nimport { definePage } from "vuesho/client";\n${code}\n</script>\n<template><p>Page</p></template>\n`;

test("the call has one shape, and a misuse fails with its position", () => {
  expect(() => component(setup(`definePage({});\ndefinePage({});`))).toThrow(
    "/site/src/pages/blog/[slug].vue:4:1: a page has one `definePage()`",
  );
  expect(() => component(setup(`const options = {};\ndefinePage(options);`))).toThrow(
    "[slug].vue:4:1: `definePage()` takes the options of the page as one object literal",
  );
  expect(() => component(setup(`definePage();`))).toThrow("one object literal");
  expect(() => component(setup(`const page = definePage({});`))).toThrow(
    "[slug].vue:3:14: `definePage()` is a macro, compiled out of the page: call it once, as a statement",
  );
  expect(() => component(setup(`if (import.meta.env.SSR) definePage({});`))).toThrow(
    "as a statement at the top level",
  );
  expect(() => component(setup(`definePage({ data: definePage });`))).toThrow("is a macro");
});

test("the argument uses imports only, since it leaves the component", () => {
  expect(() =>
    component(setup(`const title = "About";\ndefinePage({ data: { title } });`)),
  ).toThrow(
    "[slug].vue:4:22: `definePage()` is compiled out of the component, into a module of the server, so it can't use `title`, which this file declares. Import `title` from another file, or declare it inside `definePage()`.",
  );
  expect(() =>
    component(setup(`function load() {}\ndefinePage({ staticParams: () => load() });`)),
  ).toThrow("can't use `load`");
  expect(() =>
    component(
      setup(
        `import fs = require("node:fs");\ndefinePage({ staticParams: () => fs.readdirSync(".") });`,
      ),
    ),
  ).toThrow("can't use `fs`");
  expect(() =>
    component(
      setup(
        `namespace Posts { export const all = ["a"]; }\ndefinePage({ staticParams: Posts.all });`,
      ),
    ),
  ).toThrow("can't use `Posts`");
  expect(
    component(
      setup(
        `const title = "About";\ndefinePage({ data: ({ params }) => { const title = params.slug; return { title }; } });`,
      ),
    ),
  ).not.toContain("definePage");
});

test("the macro outside a page fails, in a component and in a script", () => {
  const message = "`definePage()` is a macro of a custom page";
  expect(() =>
    checkNoDefinePage(setup(`definePage({});`), "/site/src/components/Card.vue"),
  ).toThrow(`/site/src/components/Card.vue:3:1: ${message}`);
  expect(() =>
    checkNoDefinePage(
      `import { definePage } from "vuesho/client";\nexport const page = definePage;\n`,
      "/site/src/pages.ts",
    ),
  ).toThrow(`/site/src/pages.ts:2:21: ${message}`);
  expect(() =>
    checkNoDefinePage(
      `import { definePage } from "vue-router";\nimport { Link } from "vuesho/client";\ndefinePage({});\n`,
      "/site/src/other.ts",
    ),
  ).not.toThrow();
});

test("the options of a page whose component has a Markdown form give the page its Markdown, with or without the call", async () => {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-page-macro-")));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const form = 'defineOptions({ markdown: ({ props }) => `Posts: ${props.posts ?? "none"}` });';
  const sources = {
    blog: `<script setup>\nimport { definePage } from "vuesho/client";\ndefinePage({ data: { title: "Blog" }, props: { posts: 2 } });\n${form}\n</script>\n`,
    about: `<script setup>\n${form}\n</script>\n`,
  };
  const pages: CustomPageInput[] = [];
  for (const [name, source] of Object.entries(sources)) {
    const file = path.join(dir, `${name}.vue`);
    writeFileSync(file, source);
    writeFileSync(
      path.join(dir, `${name}.js`),
      (await generatePageOptionsModule(source, file, { dev: false })).code,
    );
    const mod = await import(/* @vite-ignore */ path.join(dir, `${name}.js`));
    pages.push({ file: `src/pages/${name}.vue`, path: `/${name}`, options: () => mod.default });
  }
  const site = serve(
    createSite({ files: [{ type: "page", path: "index.md", data: { title: "Home" } }] }).plugins(
      recommendedPreset(),
    ),
    { pages },
  );
  expect(await (await site("/blog.md")).text()).toBe("# Blog\n\nPosts: 2\n");
  expect(await (await site("/about.md")).text()).toBe("# /about\n\nPosts: none\n");
});

test("the options of a page in dev list the modules they import, with a value of the page named `imports` left as it is", async () => {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-page-macro-")));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const data = path.join(dir, "data.js");
  writeFileSync(data, 'export const imports = "Imported";\n');
  const source = `<script setup>\nimport { definePage } from "vuesho/client";\nimport { imports } from "./data.js";\ndefinePage({ data: { title: imports } });\n</script>\n`;
  writeFileSync(path.join(dir, "page.js"), await options(source, path.join(dir, "page.vue"), true));

  const mod = await import(/* @vite-ignore */ path.join(dir, "page.js"));
  expect(mod.default).toEqual({ data: { title: "Imported" } });
  expect(mod.imports).toHaveLength(1);
  expect(mod.imports[0]).toBe(await import(/* @vite-ignore */ data));
});
