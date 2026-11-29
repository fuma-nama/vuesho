import {
  cpSync,
  existsSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { build, cli, listen, listFiles } from "@vuesho/testing/cli";
import { createProject } from "@vuesho/testing/project";

// A site of two folders of HTML on a built Node server: `reports`, relative to the root, and a folder outside the
// project, given by its absolute path, which the server reads again on each request.

const page = (title: string) =>
  `<html><head><title>${title}</title></head><body><main><p>${title}</p></main></body></html>`;

let root: string;
let outside: string;
let copies: string;
beforeAll(async () => {
  outside = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-outside-")));
  writeFileSync(path.join(outside, "far.html"), page("Far"));
  root = await createProject(
    {
      "reports/q3.html": page("Q3"),
      "reports/meta.json": '{ "title": "Reports" }',
      "reports/chart.png": "png",
      // Neither listed nor served, since the route never serves a meta file.
      "reports/meta.yaml": "title: Draft\n",
      "reports/.hidden.html": page("Hidden"),
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { createLocalHtml, localHtmlPlugin } from "@vuesho/local-html";

const reports = createLocalHtml({ dir: "reports" });
const far = createLocalHtml({ dir: ${JSON.stringify(outside)}, files: { path: "/far-files" } });

export default createSite({
  reports: reports.source({ baseDir: "reports" }),
  far: far.source({ baseDir: "far", staleTime: 0 }),
}).plugins(localHtmlPlugin());
`,
    },
    ["@vuesho/local-html"],
  );
  symlinkSync(path.join(root, "reports/q3.html"), path.join(root, "reports/link.html"));
  build(root, { NITRO_PRESET: "node-server" });
  copies = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-output-")));
  cpSync(path.join(root, ".output"), copies, { recursive: true });
}, 120_000);
afterAll(() => {
  for (const dir of [root, outside, copies]) rmSync(dir, { recursive: true, force: true });
});

const title = async (url: URL, page: string) =>
  (await (await fetch(new URL(page, url))).text()).match(/<title>([^<]*)/)?.[1];

test("a copy of the output serves the pages and the files of a relative folder, without the project", async () => {
  const url = await listen([path.join(copies, "server/index.mjs")]);
  expect(await title(url, "/reports/q3")).toBe("Q3");
  const image = await fetch(new URL("/local-html-files/chart.png", url));
  expect(image.headers.get("Content-Type")).toBe("image/png");
  expect(await image.text()).toBe("png");
  // The output has the pages and the meta files that the source lists and the files that the route serves, and no other.
  const reports = path.join(copies, "server/reports");
  for (const file of ["q3.html", "meta.json", "chart.png"]) {
    expect(existsSync(path.join(reports, file)), file).toBe(true);
  }
  for (const file of ["meta.yaml", ".hidden.html", "link.html"]) {
    expect(existsSync(path.join(reports, file)), file).toBe(false);
  }
}, 60_000);

test("a folder given by its absolute path, outside the project, is read where it is", async () => {
  expect(listFiles(copies).filter((file) => path.basename(file) === "far.html")).toEqual([]);
  const url = await listen([path.join(copies, "server/index.mjs")]);
  expect(await title(url, "/far/far")).toBe("Far");
  writeFileSync(path.join(outside, "far.html"), page("Farther"));
  expect(await title(url, "/far/far")).toBe("Farther");
}, 60_000);

test("`vuesho preview` serves the pages and the files of a relative folder", async () => {
  const url = await listen([cli, "preview", root]);
  expect(await title(url, "/reports/q3")).toBe("Q3");
  const image = await fetch(new URL("/local-html-files/chart.png", url));
  expect(await image.text()).toBe("png");
}, 60_000);
