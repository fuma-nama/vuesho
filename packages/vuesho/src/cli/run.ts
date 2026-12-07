import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  createBuilder,
  createServer,
  createServerModuleRunner,
  loadConfigFromFile,
  mergeConfig,
  preview,
  resolveConfig,
  type InlineConfig,
  type Plugin,
  type PluginOption,
} from "vite";
import { VueshoError } from "../site/error";
import { resolveBuiltFile, OWN_MANIFEST } from "../vite/deps";
import { PLUGIN_NAME, type VueshoApi } from "../vite/state";

const VITE_CONFIG_FILES = ["js", "mjs", "ts", "cjs", "mts", "cts"].map(
  (ext) => `vite.config.${ext}`,
);

const HELP = `The command of a Vuesho site.

Usage
  vuesho dev [root]            start the development server
  vuesho build [root]          build the site into .output
  vuesho preview [root]        serve the build
  vuesho run <script> [root]   start the site as in development, without a server, and run a script that reads it
  vuesho prepare [root]        write the files that editors and the type check read, as dev and build do
  vuesho add [module...]       copy modules of the UI into the project, to change them (vuesho add --help)

A site needs no vite.config: without one, Vite runs with the Vuesho plugin and its defaults. To pass options to the
plugin or to add Vite plugins, write a vite.config with \`plugins: [vuesho()]\`, and these commands use it.

Options
  --host [host]    the host to listen on, every address without one (dev, preview)
  --port <port>    the port to listen on (dev, preview)
  --open           open the site in the browser (dev, preview)
  --base <path>    the base path of the site
  --mode <mode>    the mode of Vite
  -v, --version
  -h, --help
`;

export function parseCommand(args: string[]) {
  const isBareHost = (arg: string, i: number) =>
    arg === "--host" && (i === args.length - 1 || args[i + 1]!.startsWith("-"));

  const { values, positionals } = parseArgs({
    args: args.filter((arg, i) => !isBareHost(arg, i)),
    allowPositionals: true,
    options: {
      host: { type: "string" },
      port: { type: "string" },
      open: { type: "boolean" },
      base: { type: "string" },
      mode: { type: "string" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });

  const port = values.port === undefined ? undefined : Number(values.port);
  if (port !== undefined && !Number.isInteger(port)) {
    throw new VueshoError(
      `\`--port ${values.port}\` is not a port: write a number, like \`--port 3000\`.`,
    );
  }

  const [command, ...rest] = positionals;
  const [script, dir] = command === "run" ? rest : [undefined, rest[0]];

  const listen: Record<string, unknown> = {};
  const host = args.some(isBareHost) || values.host;
  if (host !== undefined) listen.host = host;
  if (port !== undefined) listen.port = port;
  if (values.open !== undefined) listen.open = values.open;

  const shared: InlineConfig = {};
  if (values.base !== undefined) shared.base = values.base;
  if (values.mode !== undefined) shared.mode = values.mode;

  return { command, script, dir, values, listen, shared };
}

export function resolveSiteConfig(root: string, own: InlineConfig = {}): InlineConfig {
  return VITE_CONFIG_FILES.some((name) => existsSync(path.join(root, name)))
    ? { root, ...own }
    : { root, configFile: resolveBuiltFile("site-config"), configLoader: "native", ...own };
}

async function flattenPlugins(option: PluginOption): Promise<Plugin[]> {
  const value = await option;
  if (Array.isArray(value)) return (await Promise.all(value.map(flattenPlugins))).flat();
  return value ? [value] : [];
}

function checkPlugin(root: string, plugins: readonly Plugin[]): Plugin {
  const own = plugins.find((plugin) => plugin.name === PLUGIN_NAME);
  if (own) return own;

  const file = VITE_CONFIG_FILES.find((name) => existsSync(path.join(root, name)));

  throw new VueshoError(
    `${file ?? "The config of Vite"} doesn't have the Vuesho plugin: add \`import vuesho from "vuesho/vite"\` and \`plugins: [vuesho()]\` to it, or remove the file to run with the defaults.`,
  );
}

const flushOutput = () =>
  Promise.all(
    [process.stdout, process.stderr].map(
      (stream) => new Promise((resolve) => stream.write("", resolve)),
    ),
  );

export async function run(args: string[]): Promise<void> {
  if (args[0] === "add") {
    const { runAdd } = await import("./add");
    process.exitCode = await runAdd(args.slice(1));
    return;
  }

  const { command, script, dir, values, listen, shared } = parseCommand(args);
  if (values.version) return console.log(JSON.parse(readFileSync(OWN_MANIFEST, "utf8")).version);

  if (values.help || !command) {
    console.log(HELP);
    if (!values.help) process.exitCode = 1;
    return;
  }

  if (!["dev", "build", "preview", "run", "prepare"].includes(command)) {
    throw new VueshoError(`"${command}" is not a command of vuesho.\n\n${HELP}`);
  }

  if (command === "run" && !script) {
    throw new VueshoError(
      "`vuesho run` needs the path of a script, like `vuesho run scripts/check.ts`.",
    );
  }

  const file = script && path.resolve(script);
  // Vite resolves the real path of its root only since 8.2, and Nitro takes the root that Vite is given.
  const root = realpathSync(path.resolve(dir ?? "."));
  process.chdir(root);

  if (command === "dev") {
    const server = await createServer(resolveSiteConfig(root, { ...shared, server: listen }));
    checkPlugin(root, server.config.plugins);
    await server.listen();
    server.printUrls();
    server.bindCLIShortcuts({ print: true });
  } else if (command === "build") {
    const builder = await createBuilder(resolveSiteConfig(root, shared));
    checkPlugin(root, builder.config.plugins);
    await builder.buildApp();
    // The code of the site can leave a timer or a connection open.
    await flushOutput();
    process.exit();
  } else if (command === "prepare") {
    const config = await resolveConfig(resolveSiteConfig(root, shared), "serve");
    const plugin = checkPlugin(root, config.plugins);
    await (plugin.api as VueshoApi).writeEditorFiles();
  } else if (command === "run") {
    // The dev worker of Nitro's plugins would import the server entry a second time, so the plugin is told to run
    // without them before the server is created.
    const own = resolveSiteConfig(root, shared);
    const loaded = await loadConfigFromFile(
      { command: "serve", mode: shared.mode ?? "development" },
      own.configFile || undefined,
      root,
      "error",
      undefined,
      own.configLoader,
    );

    const config = loaded?.config ?? {};
    const plugin = checkPlugin(root, await flattenPlugins(config.plugins));
    (plugin.api as VueshoApi).runScript();

    // `fs.strict` would refuse the server entry, a file of this package outside the root. The server never listens.
    const server = await createServer({
      ...mergeConfig(config, {
        ...shared,
        server: { middlewareMode: true, hmr: false, watch: null, fs: { strict: false } },
      }),
      root,
      configFile: false,
    });

    const runner = createServerModuleRunner(server.environments.ssr, { hmr: false });

    try {
      const entry: { start: () => Promise<unknown> } = await runner.import(
        resolveBuiltFile("entry-server"),
      );
      await entry.start();

      try {
        await runner.import(file!);
      } catch (error) {
        console.error(error);
        process.exitCode = 1;
      }
    } finally {
      await runner.close();
      await server.close();
    }
  } else {
    const server = await preview(resolveSiteConfig(root, { ...shared, preview: listen }));
    checkPlugin(root, server.config.plugins);
    server.printUrls();
    server.bindCLIShortcuts({ print: true });
  }
}
