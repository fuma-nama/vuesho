#!/usr/bin/env node
import path from "node:path";
import { parseArgs, styleText } from "node:util";
import * as prompts from "@clack/prompts";
import { version } from "../package.json" with { type: "json" };
import { scaffold } from "./create";
import { aiChats, DOCS_URL, linters, searches } from "./files";
import { runScript } from "./install";
import { detectPackageManager, packageManagers } from "./package-manager";
import { hasFiles, resolveTarget, SITE_DIR, type Target } from "./target";

// The command asks only what it must to give a working site: where it goes, and whether to install it and start it.
// The rest has a default that works without an account or a key, and is chosen with a flag, or added to the site later
// as the docs describe.
const help = `Creates a Vuesho site, or adds one to a project.

Usage
  npm create vuesho@latest [dir] [-- options]

Run in a project, it offers to add the site to the project, in its folder ${SITE_DIR}, with the
scripts ${SITE_DIR}:dev, ${SITE_DIR}:build and ${SITE_DIR}:preview. At the root of a workspace, the site is
a package of its own in ${SITE_DIR}.

A new site has the built-in search and no AI chat, linter or second language. Choose them
with these options, or add them later: ${DOCS_URL}

Options
  --search <name>     a search service: ${searches.filter((name) => name !== "default").join(", ")}
  --ai-chat <name>    an AI chat: ${aiChats.join(", ")}
  --i18n              two languages, en and cn
  --linter <name>     a linter for a new project: ${linters.join(", ")}
  --pm <name>         the package manager: ${packageManagers.join(", ")}
  --no-install        write the dependencies without installing them
  --no-git            create no git repository
  --force             write into a folder that has files, and replace the files that exist
  -y, --yes           ask nothing: the site goes to [dir], or my-docs, and is installed
  -v, --version
  -h, --help
`;

/** The value of an option, which is one of `choices` or none. */
function parseChoice<T extends string>(
  name: string,
  value: string | undefined,
  choices: readonly T[],
) {
  if (value === undefined || choices.includes(value as T)) return value as T | undefined;
  throw new Error(`--${name} takes ${choices.join(", ")}, not "${value}".`);
}

/** The answer of a prompt, or the end of the command when the reader cancels. */
function answer<T>(value: T | symbol): Exclude<T, symbol> {
  if (prompts.isCancel(value)) {
    prompts.cancel("Stopped.");
    process.exit(0);
  }
  return value as Exclude<T, symbol>;
}

/** The question that confirms adding the site to a project, which changes its files. */
function addQuestion(target: Exclude<Target, { kind: "new" }>) {
  return target.kind === "package"
    ? `Add the site to the workspace ${target.name}, as the package ${SITE_DIR}?`
    : `Add the site to ${target.name}, in its folder ${SITE_DIR}?`;
}

async function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      search: { type: "string" },
      "ai-chat": { type: "string" },
      linter: { type: "string" },
      i18n: { type: "boolean" },
      install: { type: "boolean" },
      git: { type: "boolean" },
      pm: { type: "string" },
      force: { type: "boolean" },
      yes: { type: "boolean", short: "y" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.help) return console.log(help);
  if (values.version) return console.log(version);

  const search = parseChoice("search", values.search, searches);
  const aiChat = parseChoice("ai-chat", values["ai-chat"], aiChats);
  const linter = parseChoice("linter", values.linter, linters);
  const pm = parseChoice("pm", values.pm, packageManagers);
  // Without a terminal, or in CI, the command asks nothing.
  const ask = !values.yes && process.stdin.isTTY && !process.env.CI;

  prompts.intro(styleText(["bgCyan", "black"], " create-vuesho "));

  // The folder of the site. In a project, the first question offers the project itself. A folder the command is given
  // that is a project is confirmed, since the site changes its files.
  let dir = positionals[0];
  if (!ask) {
    dir ??= "my-docs";
  } else if (dir === undefined) {
    const here = resolveTarget(".");
    if (here.kind !== "new" && answer(await prompts.confirm({ message: addQuestion(here) }))) {
      dir = ".";
    } else {
      dir = answer(
        await prompts.text({
          message: "Where should the site be created?",
          placeholder: "my-docs",
          defaultValue: "my-docs",
        }),
      );
    }
  } else {
    const given = resolveTarget(dir);
    if (given.kind !== "new" && !answer(await prompts.confirm({ message: addQuestion(given) }))) {
      return prompts.cancel("Stopped.");
    }
  }

  const target = resolveTarget(dir);
  let force = values.force ?? false;
  if (!force && hasFiles(target)) {
    const shown = path.relative(process.cwd(), target.root) || ".";
    if (!ask) throw new Error(`${shown} has files: pass --force to write the site into it.`);

    force = answer(
      await prompts.confirm({
        message: `${shown} has files. Write the site into it?`,
        initialValue: false,
      }),
    );
    if (!force) return prompts.cancel("Stopped.");
  }

  const packageManager = pm ?? detectPackageManager(target.project ?? target.root);
  // A package of a workspace that doesn't list its folder isn't installed with the workspace, so it can't start.
  const startable = target.kind !== "package" || target.listed;
  let install = values.install ?? true;
  let start = false;
  if (ask && values.install === undefined) {
    const installing = `Install the dependencies with ${packageManager}`;
    const message = startable ? `${installing} and start the dev server?` : `${installing}?`;
    install = answer(await prompts.confirm({ message }));
    start = install && startable;
  }

  const { steps, notes, dev, installError } = await scaffold({
    dir,
    search,
    aiChat,
    linter: target.kind === "existing" ? undefined : linter,
    i18n: values.i18n ?? false,
    install,
    git: values.git ?? true,
    force,
    packageManager,
    log: (message) => prompts.log.step(message),
  });

  if (installError) prompts.log.warn(installError.message);
  prompts.note(steps.join("\n"), "Next steps");
  for (const note of notes) prompts.log.info(note);
  if (!start || installError) return prompts.outro("Done");

  prompts.outro("Starting the dev server");
  await runScript(packageManager, dev.script, dev.cwd);
}

try {
  await run();
} catch (error) {
  prompts.cancel(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
