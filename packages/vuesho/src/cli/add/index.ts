import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { add } from "./add";
import { listModules, resolveProject } from "./project";

const help = `Copies the UI of vuesho into your project, to change it.

Usage
  vuesho add                  list the modules you can copy
  vuesho add <module...>      copy modules of the UI, like \`layouts/docs\` or \`components/card\`
  vuesho add theme            copy the default theme, which your theme then extends in place of
                              vuesho/theme/default

A copy imports the public modules of the UI from the package, and your other copies from your project. A module
that the package keeps private is copied with the copy that imports it. The packages that a copy imports and your
project lacks are installed with the package manager of your lockfile.

Options
  --from <package>     copy from a package built on vuesho, like @vuesho/openapi, to <dir>/<package>
  --dir <path>         where modules go (default: src/ui)
  --overwrite          replace files that exist
`;

const LOCKFILES: [file: string, command: string][] = [
  ["pnpm-lock.yaml", "pnpm add"],
  ["yarn.lock", "yarn add"],
  ["bun.lock", "bun add"],
  ["bun.lockb", "bun add"],
  ["package-lock.json", "npm install"],
];

/** `vuesho add`, with the arguments after `add`. It returns the exit code. */
export async function runAdd(args: string[]): Promise<number> {
  const { values, positionals: modules } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      from: { type: "string" },
      dir: { type: "string" },
      overwrite: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) {
    console.log(help);
    return 0;
  }

  const root = process.cwd();
  const project = resolveProject(root, { uiDir: values.dir, from: values.from });

  if (modules.length === 0) {
    const listed = [...listModules(project).keys()];
    if (listed.length > 0) {
      console.log(listed.join("\n"));
      return 0;
    }
    console.error(`${project.packageName} has no UI to copy: it has no module in \`src/ui\`.`);
    return 1;
  }

  const result = await add(project, modules, { overwrite: values.overwrite });
  for (const file of result.written) console.log(`+ ${path.relative(root, file)}`);
  if (result.along.size > 0) {
    console.log(
      `The copies import modules that ${project.packageName} keeps private, which came with them: ${[...result.along].join(", ")}`,
    );
  }
  for (const file of result.relinked)
    console.log(`~ ${path.relative(root, file)} (now imports your copy)`);
  for (const file of result.skipped) {
    console.log(`  ${path.relative(root, file)} exists, kept (--overwrite replaces it)`);
  }

  let code = 0;
  // A range like `^3.5.0 || ^3.6.0` has characters of the shell, like `^`, which escapes the next one on Windows, so
  // the command quotes each package.
  const packages = Object.entries(result.missing).map(([name, range]) => `"${name}@${range}"`);
  if (packages.length > 0) {
    // The command that adds packages to the project, by its lockfile, which can be at the root of its workspace.
    let install = "npm install";
    for (let dir = root; ; dir = path.dirname(dir)) {
      const found = LOCKFILES.find(([file]) => existsSync(path.join(dir, file)));
      if (found) {
        install = found[1];
        break;
      }
      if (path.dirname(dir) === dir) break;
    }

    const command = `${install} ${packages.join(" ")}`;
    console.log(
      `\nYour copies import packages your project doesn't depend on yet. Installing them:\n  ${command}`,
    );
    // The package managers are scripts on Windows, which only a shell runs, so the command runs in a shell, as printed.
    const { status } = spawnSync(command, { cwd: root, shell: true, stdio: "inherit" });
    if (status !== 0) {
      console.error(`\nThe install failed. Run it again once its error is fixed:\n  ${command}`);
      code = 1;
    }
  }

  for (const [module, use] of Object.entries(result.unused)) {
    if ("slots" in use && use.wrapper) {
      const { layout, key, file, code } = use.wrapper;
      const name = path.basename(file, ".vue");
      const indented = code.trimEnd().replace(/^(?=.)/gm, "  ");
      console.log(
        `\nYour copy of ${module} replaces its part of the ${layout} layout once a wrapper of the layout fills the slot with it, like ${path.relative(root, file)}:\n${indented}\nand your theme renders the pages of the layout with the wrapper, in ${path.relative(root, use.theme)}:\n  import ${name} from "./${path.basename(file)}";\n  layouts: { ${key}: ${name} }\nThe slots of your theme would put the copy in every layout that has this part, not only in the ${layout} layout. See "Using Layout Wrappers" in the docs of the theme.`,
      );
      continue;
    }
    if ("slots" in use) {
      const entries = Object.entries(use.slots)
        .map(([slot, name]) => `${/^\w+$/.test(slot) ? slot : JSON.stringify(slot)}: ${name}`)
        .join(", ");
      console.log(
        `\nYour copy of ${module} replaces its part of the layout once your theme fills the slot with it, in ${path.relative(root, use.theme)}:\n  import { ${Object.values(use.slots).join(", ")} } from "${use.specifier}";\n  slots: { ${entries} }\nSee "Replacing a Part" in the docs of the theme.`,
      );
      continue;
    }

    let next = "Import it from a file of your project.";
    if (use.markdownComponents) {
      next =
        'A page uses a component of your copy by name once a file of `src/components/content/`, named after the component, re-exports it as its default export. See "Custom Components" in the docs of Markdown.';
    } else if (use.importedBy.length > 0) {
      const from = values.from ? ` --from ${values.from}` : "";
      const commands = use.importedBy.map((name) => `  npx vuesho add ${name}${from}`);
      next = `Copy a module that imports it, or import it from a file of your project:\n${commands.join("\n")}`;
    }
    console.log(
      `\nNothing in your project imports your copy of ${module} yet, so your site doesn't use it. ${next}`,
    );
  }

  return code;
}
