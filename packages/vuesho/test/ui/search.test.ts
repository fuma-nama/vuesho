// @vitest-environment jsdom
// The text of search results comes from pages, and a remote content source lets anyone write a page. Fumadocs UI
// renders that text with React, which never runs the scripts and handlers of what it renders, but Vue does. So
// `parseResults()` keeps only the elements and attributes that can't run code, and the dialog renders nothing else.
import { afterEach, expect, test, vi } from "vitest";
import { createApp, h, nextTick, reactive } from "vue";
import { createSite } from "../../src/site/site";
import { zbsearchPlugin } from "../../src/search/zbsearch";
import type { SortedResult } from "../../src/search/result";
import DefaultSearchDialog from "../../src/ui/components/dialog/search-default";
import { parseResults } from "../../src/ui/search/parse";
import { useSearchFunction } from "../../src/ui/search/use-search";
import { SearchDialog, SearchDialogList } from "../../src/ui/components/dialog/search";
import { serve } from "@vuesho/testing/serve";
import { mount, stubBrowser } from "@vuesho/testing/dom";
import { createTestState } from "@vuesho/testing/state";

stubBrowser();

/** Hostile text of a page, each with the text the dialog shows of it. */
const hostile: [source: string, text: string][] = [
  ["<script>alert(1)</script>", ""],
  ['<iframe srcdoc="<script>alert(1)</script>"></iframe>', ""],
  ["<style>body { display: none }</style>", ""],
  ['<img src="x" onerror="alert(1)">', ""],
  ['<div onanimationstart="alert(1)" style="animation: spin 1s">spin</div>', "spin"],
  ['a <span onpointerenter="alert(1)">hover</span> b', "a hover b"],
  ['<a href="javascript:alert(1)" onclick="alert(1)">link</a>', "link"],
  ["[markdown link](javascript:alert(1))", "markdown link"],
  ['<svg onload="alert(1)"><script>alert(1)</script></svg>', ""],
  ['<math><mtext><img src="x" onerror="alert(1)"></mtext></math>', ""],
  [
    '<form action="javascript:alert(1)"><button formaction="javascript:alert(1)">go</button></form>',
    "",
  ],
  // The text of a control is a label of what was removed, so it goes too, while the text around it stays.
  ["before <button>go</button> after", "before  after"],
  ['<object data="javascript:alert(1)"></object><embed src="javascript:alert(1)">', ""],
  // Other elements are unwrapped, so the text of a page stays searchable.
  ['<details open ontoggle="alert(1)"><summary>more</summary>hidden</details>', "morehidden"],
  ['<template><img src="x" onerror="alert(1)"></template>', ""],
  // An element unknown to HTML, like a component of MDX, shows with its name.
  ['<Callout onclick="alert(1)" type="warn">careful</Callout>', "calloutcareful"],
  ['<x-widget onclick="alert(1)">widget</x-widget>', "widget"],
  ['<td onmouseover="alert(1)" align="right">cell</td>', "cell"],
];

/** The elements and attributes the dialog renders of a result. Any other element or attribute can run code. */
const safeElements = new Set(
  "b blockquote br code del div em h1 h2 h3 h4 h5 h6 hr i kbd li ol p pre s span strong sub sup table tbody td tfoot th thead tr u ul".split(
    " ",
  ),
);
const safeAttribute = (element: Element, name: string, value: string) =>
  ["class", "id", "role", "aria-selected"].includes(name) ||
  name.startsWith("data-") ||
  (["TD", "TH"].includes(element.tagName) &&
    (["colspan", "rowspan"].includes(name) ||
      (name === "style" && /^text-align: (left|right|center);$/.test(value))));

const result = (content: string, i = 0, type: SortedResult["type"] = "text"): SortedResult => ({
  id: `r${i}`,
  url: "/docs/page",
  type,
  content,
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Renders the list of the dialog with the results, and gives it with the warnings of Vue. */
async function renderList(results: SortedResult[]) {
  const issues: string[] = [];
  const { provide } = await createTestState();
  const app = createApp({
    render: () =>
      h(
        SearchDialog,
        { open: false, search: "alert", data: { query: "alert", items: parseResults(results) } },
        () => h(SearchDialogList),
      ),
  });
  provide(app);
  app.config.warnHandler = (message) => void issues.push(message);
  const { container } = mount(app);
  await nextTick();
  return { list: container.querySelector('[role="listbox"]')!, issues };
}

test("the dialog renders hostile results as text, without code to run", async () => {
  const { list, issues } = await renderList([
    ...hostile.map(([source], i) => result(source, i)),
    {
      ...result("| a | b |\n| --- | --- |\n| <img src=x onerror=alert(1)> | `x` |", 99),
      table: "t",
    },
  ]);

  expect(issues).toEqual([]);
  const options = [...list.querySelectorAll('[role="option"]')];
  expect(options.map((option) => option.textContent)).toEqual([
    ...hostile.map(([, text]) => text),
    "x",
  ]);
  for (const option of options) {
    for (const element of option.querySelectorAll("*")) {
      expect(safeElements, element.outerHTML).toContain(element.tagName.toLowerCase());
      for (const { name, value } of element.attributes) {
        expect(safeAttribute(element, name, value), `${name} of ${element.outerHTML}`).toBe(true);
      }
    }
  }
});

test("formatting, highlights and unknown elements are kept", async () => {
  const { list } = await renderList([
    result(
      "**bold** _em_ `code` <del>old</del> <mark>hit</mark> <kbd>K</kbd> <sub>2</sub> " +
        '<Callout type="warn" data-kind="note" class="box">careful</Callout>',
    ),
  ]);
  expect(list.querySelector(".prose")!.innerHTML.replace(/<!--[^>]*-->/g, "")).toBe(
    [
      '<p class="min-w-0"><strong>bold</strong> <em>em</em> <code>code</code> <del>old</del> ',
      '<span class="text-fd-primary underline">hit</span> <kbd>K</kbd> <sub>2</sub> ',
      // The element unknown to HTML, with its name and its attributes.
      '<span class="inline-flex max-w-full items-center border p-0.5 rounded-md bg-fd-card text-fd-card-foreground divide-x divide-fd-border">',
      '<code data-highlight-ignore="" class="not-prose rounded-sm px-0.5 me-1 bg-fd-primary font-medium text-xs text-fd-primary-foreground border-none">callout</code>',
      '<code data-highlight-ignore="" class="not-prose truncate text-xs text-fd-muted-foreground px-1"><span class="text-fd-card-foreground">data-kind: </span>note</code>',
      '<code data-highlight-ignore="" class="not-prose truncate text-xs text-fd-muted-foreground px-1"><span class="text-fd-card-foreground">class: </span>box</code>',
      '<span class="ps-1">careful</span></span></p>',
    ].join(""),
  );
});

test("the Markdown of a result: a table, `<mark>`, an element unknown to HTML and character references", async () => {
  const { list } = await renderList([
    result("Page", 0, "page"),
    {
      ...result(
        "| Name | Value |\n| --- | :-: |\n| `a &amp; b` | <mark>&lt;x&gt;</mark> &copy; |",
        1,
      ),
      table: "t",
    },
    result('A &quot;quote&quot; &#169; &#x41; <Badge tone="info">new</Badge> <mark>hit</mark>', 2),
  ]);
  expect(list.innerHTML.replace(/<!--[^>]*-->/g, "")).toMatchInlineSnapshot(
    `"<div id="fd-search-option-r0" role="option" aria-selected="true" class="cursor-default relative shrink-0 px-2.5 py-2 text-sm overflow-hidden rounded-lg bg-fd-accent text-fd-accent-foreground"><div class="inline-flex items-center text-fd-muted-foreground text-xs empty:hidden"></div><div class="prose prose-sm min-w-0 font-medium text-inherit"><p class="min-w-0">Page</p></div></div><div role="group" aria-labelledby="fd-search-table-r1" class="ms-3 shrink-0 border-s py-2 ps-3.25 pe-2.5"><div class="grid gap-x-3 overflow-hidden rounded-lg border bg-fd-card text-sm" style="grid-template-columns: fit-content(30%) minmax(30%, 1fr);"><div id="fd-search-table-r1" aria-hidden="true" class="col-span-full grid grid-cols-subgrid bg-fd-secondary px-3 py-1 text-xs text-fd-muted-foreground"><div class="min-w-0 not-last:truncate last:line-clamp-2">Name</div><div style="text-align: center;" class="min-w-0 not-last:truncate last:line-clamp-2">Value</div></div><div id="fd-search-option-r1" role="option" aria-selected="false" class="cursor-default col-span-full grid grid-cols-subgrid items-baseline px-3 py-1.5 not-first:border-t"><div class="contents"><div class="min-w-0 not-last:truncate last:line-clamp-2"><code>a &amp;amp; b</code></div><div style="text-align: center;" class="min-w-0 not-last:truncate last:line-clamp-2"><span class="text-fd-primary underline">&lt;x&gt;</span> ©</div></div></div></div></div><div id="fd-search-option-r2" role="option" aria-selected="false" class="cursor-default relative shrink-0 px-2.5 py-2 text-sm overflow-hidden rounded-lg"><div class="inline-flex items-center text-fd-muted-foreground text-xs empty:hidden"></div><div role="none" class="absolute inset-s-3 inset-y-0 w-px bg-fd-border"></div><div class="prose prose-sm min-w-0 ps-4 text-fd-popover-foreground/80"><p class="min-w-0">A "quote" © A <span class="inline-flex max-w-full items-center border p-0.5 rounded-md bg-fd-card text-fd-card-foreground divide-x divide-fd-border"><code data-highlight-ignore="" class="not-prose rounded-sm px-0.5 me-1 bg-fd-primary font-medium text-xs text-fd-primary-foreground border-none">badge</code><span class="ps-1">new</span></span> <span class="text-fd-primary underline">hit</span></p></div></div>"`,
  );
});

test("rows of a table are gathered under its header, in the page they belong to", async () => {
  const table = "| Prop | Type |\n| --- | --- |\n| `a` | `string` |";
  const row = (name: string) => `| Prop | Type |\n| --- | --- |\n| \`${name}\` | \`number\` |`;
  const { list } = await renderList([
    result("Page", 0, "page"),
    { ...result(table, 1), table: "props" },
    { ...result(row("b"), 2), table: "props" },
    result("Other page", 3, "page"),
    { ...result(row("c"), 4), table: "props" },
  ]);

  const cells = (row: Element) =>
    [...row.querySelectorAll(".min-w-0")].map((cell) => cell.textContent);
  const shown = [...list.children].map((child) =>
    child.getAttribute("role") === "group"
      ? {
          header: cells(child.querySelector('[aria-hidden="true"]')!),
          rows: [...child.querySelectorAll('[role="option"]')].map(cells),
        }
      : child.textContent,
  );
  expect(shown).toEqual([
    "Page",
    {
      header: ["Prop", "Type"],
      rows: [
        ["a", "string"],
        ["b", "number"],
      ],
    },
    "Other page",
    { header: ["Prop", "Type"], rows: [["c", "number"]] },
  ]);
});

/** Serves a site whose search plugin searches on the server, and gives the paths that `fetch` requests. */
function serveSearch() {
  const site = createSite({
    files: [{ type: "page", path: "deploy.md", data: { title: "Deploy" } }],
  }).plugins(
    {
      name: "content",
      getPageStructuredData: () => ({
        headings: [],
        contents: [{ content: "Upload the output." }],
      }),
    },
    zbsearchPlugin({ render: "dynamic" }),
  );
  const get = serve(site, { theme: { bodies: {} } });
  const requested: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const { pathname, search } = new URL(String(url));
    requested.push(pathname);
    return get(pathname + search);
  });
  return requested;
}

test("the default dialog of the UI searches the search API that the site's search plugin serves in the language of the page", async () => {
  const requested = serveSearch();
  const { provide } = await createTestState();
  const app = createApp(() => h(DefaultSearchDialog, { open: true, delayMs: 0 }));
  provide(app);
  mount(app);
  const input = await vi.waitFor(() => {
    const input = document.querySelector<HTMLInputElement>("[data-fd-search-dialog-input]");
    expect(input).not.toBeNull();
    return input!;
  });
  input.value = "upload";
  input.dispatchEvent(new Event("input"));
  await vi.waitFor(() =>
    expect([...document.querySelectorAll('[role="option"]')].map((el) => el.textContent)).toEqual([
      "Deploy",
      "Upload the output.",
    ]),
  );
  expect(requested).toEqual(["/_vuesho/search/en"]);
});

test("`useSearchFunction()` follows a change of its options, like the props they come from", async () => {
  const options = reactive({ delayMs: 60_000, allowEmpty: false });
  const run = vi.fn((query: string): SortedResult[] => [result(query, 0, "page")]);
  let search!: ReturnType<typeof useSearchFunction>;
  const app = createApp({
    setup() {
      search = useSearchFunction(run, options);
      return () => null;
    },
  });
  mount(app);

  search.onSearchChange("deploy");
  await nextTick();
  options.delayMs = 0;
  await vi.waitFor(() => expect(run).toHaveBeenCalledWith("deploy"));

  search.onSearchChange("");
  await nextTick();
  options.allowEmpty = true;
  await vi.waitFor(() => expect(run).toHaveBeenCalledWith(""));
});
