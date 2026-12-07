import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({
  options: {
    sites: { type: "string" },
    runs: { type: "string", default: "5" },
    warmup: { type: "string", default: "1" },
    only: { type: "string" },
    label: { type: "string", default: "" },
    "max-busy": { type: "string", default: "6" },
    "wait-minutes": { type: "string", default: "15" },
    retries: { type: "string", default: "5" },
    results: { type: "string" },
    summary: { type: "boolean", default: false },
    weights: { type: "boolean", default: false },
  },
});
if (!args.sites) {
  throw new Error("Usage: node scripts/bench/run.ts --sites <sites> [--runs 5] [--summary]");
}
const SITES = path.resolve(args.sites);
const RESULTS = path.resolve(args.results ?? path.join(SITES, "results.jsonl"));

interface Tool {
  command: [script: string, ...args: string[]];
  cwd?: string;
  clean: string[];
  output: string;
}

const TOOLS: Record<string, Tool> = {
  vuesho: {
    command: ["node_modules/vuesho/cli.js", "build"],
    clean: [
      ".output",
      ".nitro",
      "node_modules/.vite",
      "node_modules/.nitro",
      "node_modules/.vuesho",
    ],
    output: ".output/public",
  },
  vitepress: {
    command: ["node_modules/vitepress/bin/vitepress.js", "build"],
    // Run from `docs`, as the Vitest and tsdown docs' own scripts do: the Twoslash and UnoCSS configs of the tsdown
    // docs read files relative to it.
    cwd: "docs",
    clean: ["docs/.vitepress/cache", "docs/.vitepress/dist"],
    output: "docs/.vitepress/dist",
  },
};
const SERIES = ["vitest-vitepress", "vitest-vuesho", "fumadocs-vitepress", "fumadocs-vuesho"];
const toolOf = (series: string) => series.split("-").at(-1)!;
const siteOf = (series: string) => series.slice(0, series.lastIndexOf("-"));
const docsOf = (series: string) => series.split("-")[0]!;

interface Usage {
  userS: number;
  sysS: number;
  maxRssMB: number;
  footprintMB?: number;
}

const TIME: { args: string[]; read: (text: string) => Usage } =
  process.platform === "darwin"
    ? {
        args: ["-l"],
        read: (text) => ({
          userS: number(text, /([\d.]+) user/),
          sysS: number(text, /([\d.]+) sys/),
          maxRssMB: number(text, /(\d+)\s+maximum resident set size/) / 1048576,
          footprintMB: number(text, /(\d+)\s+peak memory footprint/) / 1048576,
        }),
      }
    : {
        args: ["-v"],
        read: (text) => ({
          userS: number(text, /User time \(seconds\): ([\d.]+)/),
          sysS: number(text, /System time \(seconds\): ([\d.]+)/),
          maxRssMB: number(text, /Maximum resident set size \(kbytes\): (\d+)/) / 1024,
        }),
      };
const number = (text: string, pattern: RegExp) => Number(pattern.exec(text)?.[1] ?? Number.NaN);

function sizeOf(dir: string): { bytes: number; html: number } {
  let bytes = 0;
  let html = 0;
  for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    const file = path.join(dir, name);
    const stat = statSync(file);
    if (stat.isDirectory()) {
      const inner = sizeOf(file);
      bytes += inner.bytes;
      html += inner.html;
    } else {
      bytes += stat.size;
      if (name.endsWith(".html")) html++;
    }
  }
  return { bytes, html };
}

const busyMs = () =>
  os.cpus().reduce((sum, { times }) => sum + times.user + times.nice + times.sys + times.irq, 0);

async function waitForQuiet(): Promise<number> {
  const until = Date.now() + Number(args["wait-minutes"]) * 60_000;
  while (true) {
    const before = busyMs();
    const start = performance.now();
    await sleep(1000);
    const busy = (busyMs() - before) / (performance.now() - start);
    if (busy <= Number(args["max-busy"])) return busy;
    if (Date.now() > until) {
      throw new Error(
        `The machine stayed busy for ${args["wait-minutes"]} minutes: ${busy.toFixed(1)} cores.`,
      );
    }
    console.log(
      `waiting for the machine to settle: ${busy.toFixed(1)} cores busy, at most ${args["max-busy"]}`,
    );
    await sleep(4000);
  }
}

interface Peak {
  pid: number;
  threadId: number;
  argv?: string[];
  heapUsed: number;
  rss: number;
}

interface Row extends Usage {
  label: string;
  series: string;
  run: number;
  warmup: boolean;
  exit: number | null;
  wallS: number;
  processes: number;
  rssSumMB: number;
  mainHeapMB: number | undefined;
  outputMB: number;
  pages: number;
  quietCores: number;
  otherCores: number;
  contended: boolean;
  node: string;
  at: string;
  error?: string;
}

function build(series: string, run: number, warmup: boolean, quiet: number): Row {
  const site = path.join(SITES, series);
  const tool = TOOLS[toolOf(series)]!;
  for (const dir of tool.clean) rmSync(path.join(site, dir), { recursive: true, force: true });
  const watch = path.join(os.tmpdir(), `vuesho-bench-${process.pid}`);
  rmSync(watch, { recursive: true, force: true });
  mkdirSync(watch, { recursive: true });
  const busyBefore = busyMs();
  const start = performance.now();
  const [script, ...options] = tool.command;
  const result = spawnSync(
    "/usr/bin/time",
    [...TIME.args, process.execPath, path.join(site, script), ...options],
    {
      cwd: path.join(site, tool.cwd ?? ""),
      env: {
        ...process.env,
        FORCE_COLOR: "0",
        NODE_OPTIONS: `--import=${path.join(import.meta.dirname, "heapwatch.ts")}`,
        HEAPWATCH_OUT: path.join(watch, "peak"),
      },
      maxBuffer: 1 << 28,
    },
  );
  const wallS = (performance.now() - start) / 1000;
  const busyS = (busyMs() - busyBefore) / 1000;
  const stderr = result.stderr.toString();
  const peaks = readdirSync(watch).map(
    (name) => JSON.parse(readFileSync(path.join(watch, name), "utf8")) as Peak,
  );
  rmSync(watch, { recursive: true, force: true });
  const processes = new Map<number, number>();
  for (const peak of peaks) {
    processes.set(peak.pid, Math.max(processes.get(peak.pid) ?? 0, peak.rss));
  }
  const main = peaks.find(
    (peak) => peak.threadId === 0 && peak.argv?.[0]?.endsWith(tool.command[0]),
  );
  const output = sizeOf(path.join(site, tool.output));
  const time = TIME.read(stderr);
  const otherCores = (busyS - time.userS - time.sysS) / wallS;
  const row: Row = {
    label: args.label,
    series,
    run,
    warmup,
    exit: result.status,
    wallS,
    ...time,
    processes: processes.size,
    rssSumMB: [...processes.values()].reduce((sum, rss) => sum + rss, 0),
    mainHeapMB: main?.heapUsed,
    outputMB: output.bytes / 1048576,
    pages: output.html,
    quietCores: quiet,
    otherCores,
    contended: otherCores > Number(args["max-busy"]),
    node: process.version,
    at: new Date().toISOString(),
  };
  if (result.status !== 0) {
    row.error = `${result.stdout}${stderr}`
      .split("\n")
      .filter((line) => /error/i.test(line))
      .slice(0, 3)
      .join(" | ");
  }
  mkdirSync(path.dirname(RESULTS), { recursive: true });
  appendFileSync(RESULTS, `${JSON.stringify(row)}\n`);
  return row;
}

const median = (values: (number | undefined)[]) => {
  const sorted = values
    .filter((value): value is number => Number.isFinite(value))
    .toSorted((a, b) => a - b);
  if (!sorted.length) return Number.NaN;
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

type Measure =
  | "wallS"
  | "userS"
  | "sysS"
  | "maxRssMB"
  | "footprintMB"
  | "mainHeapMB"
  | "processes"
  | "outputMB"
  | "pages";

interface Stats {
  runs: string;
  wall: number;
  min: number;
  max: number;
  user: number;
  sys: number;
  rss: number;
  footprint: number;
  heap: number;
  processes: number;
  output: number;
  pages: number;
  other: number;
  maxOther: number;
}

function summary() {
  const rows = existsSync(RESULTS)
    ? readFileSync(RESULTS, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Row)
        .filter((row) => row.label === args.label && !row.warmup && !row.contended)
    : [];
  const fixed = (value: number, digits = 1) =>
    Number.isFinite(value) ? value.toFixed(digits) : "–";
  const stats: Record<string, Stats> = {};
  const names = [...new Set([...SERIES, ...rows.map((row) => row.series)])];
  for (const series of names) {
    const list = rows.filter((row) => row.series === series);
    if (!list.length) continue;
    const ok = list.filter((row) => row.exit === 0);
    const of = (key: Measure) => median(ok.map((row) => row[key]));
    stats[series] = {
      runs: `${ok.length}${list.length > ok.length ? ` (+${list.length - ok.length} failed)` : ""}`,
      wall: of("wallS"),
      min: Math.min(...ok.map((row) => row.wallS)),
      max: Math.max(...ok.map((row) => row.wallS)),
      user: of("userS"),
      sys: of("sysS"),
      rss: of("maxRssMB"),
      footprint: of("footprintMB"),
      heap: of("mainHeapMB"),
      processes: of("processes"),
      output: of("outputMB"),
      pages: of("pages"),
      other: median(list.map((row) => row.otherCores)),
      maxOther: Math.max(...list.map((row) => row.otherCores)),
    };
  }
  const lines = [
    `label: ${args.label || "(none)"}`,
    "",
    "| series | runs | wall median (min–max) s | user s | sys s | peak RSS MB | footprint MB | main heap MB | processes | output MB | pages | other cores median (max) |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const [series, s] of Object.entries(stats)) {
    lines.push(
      `| ${series} | ${s.runs} | ${fixed(s.wall, 2)} (${fixed(s.min, 2)}–${fixed(s.max, 2)}) | ${fixed(s.user)} | ${fixed(s.sys)} | ${fixed(s.rss, 0)} | ${fixed(s.footprint, 0)} | ${fixed(s.heap, 0)} | ${fixed(s.processes, 0)} | ${fixed(s.output)} | ${fixed(s.pages, 0)} | ${fixed(s.other, 2)} (${fixed(s.maxOther, 2)}) |`,
    );
  }
  lines.push("");
  const sites = new Set<string>();
  for (const series of Object.keys(stats)) sites.add(siteOf(series));
  for (const site of sites) {
    const vuesho = stats[`${site}-vuesho`];
    const vitepress = stats[`${site}-vitepress`];
    if (!vuesho || !vitepress) continue;
    const ratio = vuesho.wall / vitepress.wall;
    const time = ratio <= 0.5;
    const memory = vuesho.rss < vitepress.rss;
    lines.push(
      `${site}: wall ${fixed(vuesho.wall, 2)} s against ${fixed(vitepress.wall, 2)} s, ${fixed(ratio, 2)} of VitePress (${time ? "pass" : "fail"}: at most 0.50); peak RSS ${fixed(vuesho.rss, 0)} MB against ${fixed(vitepress.rss, 0)} MB (${memory ? "pass" : "fail"}: less)`,
    );
  }
  console.log(lines.join("\n"));
}

function weights() {
  const lines = [
    "| series | pages | HTML KB | JavaScript and data KB | CSS KB | total KB |",
    "|---|---|---|---|---|---|",
  ];
  for (const series of args.only?.split(",") ?? SERIES) {
    const output = path.join(SITES, series, TOOLS[toolOf(series)]!.output);
    if (!existsSync(output)) continue;
    const gzipped = new Map<string, number>();
    const gzipOf = (file: string) => {
      let size = gzipped.get(file);
      if (size === undefined) {
        size = existsSync(file) ? gzipSync(readFileSync(file)).length / 1024 : 0;
        gzipped.set(file, size);
      }
      return size;
    };
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const file = path.join(dir, name);
        if (statSync(file).isDirectory()) walk(file);
        else if (name.endsWith(".html") && name !== "404.html") pages.push(file);
      }
    };
    walk(output);
    const rows = pages.map((page) => {
      const html = readFileSync(page, "utf8");
      const files = { script: new Set<string>(), style: new Set<string>() };
      for (const [tag] of html.matchAll(/<(?:link|script)\b[^>]*>/g)) {
        const url = /\b(?:href|src)="(\/[^"#?]*)/.exec(tag)?.[1];
        if (!url) continue;
        const rel = (/\brel="([^"]*)"/.exec(tag)?.[1] ?? "").split(/\s+/);
        const as = /\bas="([^"]*)"/.exec(tag)?.[1];
        if (rel.includes("stylesheet") || (rel.includes("preload") && as === "style")) {
          files.style.add(url);
        } else if (
          tag.startsWith("<script") ||
          rel.includes("modulepreload") ||
          (rel.includes("preload") && (as === "script" || as === "fetch"))
        ) {
          files.script.add(url);
        }
      }
      const sum = (urls: Set<string>) =>
        [...urls].reduce((total, url) => total + gzipOf(path.join(output, url)), 0);
      return { html: gzipOf(page), script: sum(files.script), style: sum(files.style) };
    });
    const of = (key: "html" | "script" | "style") => median(rows.map((row) => row[key]));
    const fixed = (value: number) => value.toFixed(1);
    lines.push(
      `| ${series} | ${rows.length} | ${fixed(of("html"))} | ${fixed(of("script"))} | ${fixed(of("style"))} | ${fixed(median(rows.map((row) => row.html + row.script + row.style)))} |`,
    );
  }
  console.log(lines.join("\n"));
}

if (args.weights) {
  weights();
} else if (args.summary) {
  summary();
} else {
  const seriesByDocs = new Map<string, string[]>();
  for (const series of args.only?.split(",") ?? SERIES) {
    if (!existsSync(path.join(SITES, series))) {
      console.log(`${series}: no site, run the port scripts first`);
      continue;
    }
    const docs = docsOf(series);
    const list = seriesByDocs.get(docs);
    if (list) list.push(series);
    else seriesByDocs.set(docs, [series]);
  }
  const warmups = Number(args.warmup);
  for (const list of seriesByDocs.values()) {
    for (let run = 0; run < warmups + Number(args.runs); run++) {
      const warmup = run < warmups;
      for (const series of list) {
        for (let attempt = 0; ; attempt++) {
          const row = build(series, run, warmup, await waitForQuiet());
          console.log(
            `${series} ${warmup ? "warm-up" : `run ${run - warmups + 1}`}: ${row.exit === 0 ? "" : `exit ${row.exit}, `}${row.wallS.toFixed(2)} s, ${row.maxRssMB.toFixed(0)} MB, other processes ${row.otherCores.toFixed(1)} cores${row.contended ? ", contended" : ""}${row.error ? `, ${row.error}` : ""}`,
          );
          if (!row.contended || warmup) break;
          if (attempt === Number(args.retries)) {
            throw new Error(
              `${series} was contended in ${attempt + 1} attempts of run ${run - warmups + 1}.`,
            );
          }
        }
      }
    }
  }
  summary();
}
