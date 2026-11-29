import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { parseCommand, run, resolveSiteConfig } from "../../src/cli/run";

const project = () => {
  const root = mkdtempSync(path.join(tmpdir(), "vuesho-cli-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  return root;
};

test("a project without a `vite.config` runs with the plugin and its defaults, from a config file", async () => {
  const root = project();
  const config = resolveSiteConfig(root, { base: "/docs/" });
  expect(config).toMatchObject({ root, base: "/docs/", configLoader: "native" });
  // The config is a file, so Vite loads it again when the server restarts and creates new plugins.
  const { default: own } = await import(config.configFile as string);
  const { default: again } = await import(`${config.configFile}?again`);
  const names = [own.plugins].flat(3).map((plugin) => (plugin as { name?: string })?.name);
  expect(names).toContain("vuesho");
  expect(again.plugins[0]).not.toBe(own.plugins[0]);
});

test("a project with a `vite.config` runs with it, as Vite loads it", () => {
  for (const name of ["vite.config.ts", "vite.config.mjs"]) {
    const root = project();
    writeFileSync(path.join(root, name), "export default {};\n");
    const config = resolveSiteConfig(root, { mode: "staging" });
    expect(config).toEqual({ root, mode: "staging" });
  }
});

test("`--host` without a value listens on every address, as with Vite's own command", () => {
  expect(parseCommand(["dev", "--host"]).listen).toEqual({ host: true });
  expect(parseCommand(["preview", "--host", "--port", "3000"]).listen).toEqual({
    host: true,
    port: 3000,
  });
  expect(parseCommand(["dev", "site", "--host", "0.0.0.0"])).toMatchObject({
    dir: "site",
    listen: { host: "0.0.0.0" },
  });
  expect(parseCommand(["build", "site"]).listen).toEqual({});
});

test("a `vite.config` without the plugin, an unknown command and a bad port fail with the fix", async () => {
  const root = project();
  writeFileSync(path.join(root, "vite.config.mjs"), "export default {};\n");
  // The command makes the root of the site the working folder of the process, so the test restores it.
  const cwd = process.cwd();
  try {
    await expect(run(["build", root])).rejects.toThrow(
      'vite.config.mjs doesn\'t have the Vuesho plugin: add `import vuesho from "vuesho/vite"` and `plugins: [vuesho()]` to it',
    );
  } finally {
    process.chdir(cwd);
  }
  await expect(run(["serve"])).rejects.toThrow('"serve" is not a command of vuesho.');
  await expect(run(["dev", "--port", "abc"])).rejects.toThrow("`--port abc` is not a port");
});

test("`--version` prints the version of the package", async () => {
  const { version } = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  ) as { version: string };
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await run(["--version"]);
    expect(log).toHaveBeenCalledWith(version);
  } finally {
    log.mockRestore();
  }
});
