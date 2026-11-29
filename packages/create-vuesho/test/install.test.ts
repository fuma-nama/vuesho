import { EventEmitter } from "node:events";
import { expect, onTestFinished, test, vi } from "vitest";

const spawn = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ spawn }));

test("on Windows, a package manager runs in a shell as one command line, without arguments that Node deprecates", async () => {
  const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
  Object.defineProperty(process, "platform", { value: "win32" });
  onTestFinished(() => void Object.defineProperty(process, "platform", platform));
  spawn.mockImplementation(() => {
    const child = new EventEmitter();
    queueMicrotask(() => child.emit("close", 0));
    return child;
  });
  const { installDependencies } = await import("../src/install");
  await installDependencies("pnpm", "/site");
  expect(spawn.mock.calls).toEqual([
    ["pnpm install", expect.objectContaining({ cwd: "/site", shell: true })],
  ]);
});

test("a dev server that fails to start fails the command, naming the script", async () => {
  spawn.mockImplementation(() => {
    const child = new EventEmitter();
    queueMicrotask(() => child.emit("close", 1, null));
    return child;
  });
  const { runScript } = await import("../src/install");
  await expect(runScript("pnpm", "dev", "/site")).rejects.toThrow("`pnpm run dev` failed");
});

test("a package manager that can't run fails the dev server's start", async () => {
  spawn.mockImplementation(() => {
    const child = new EventEmitter();
    queueMicrotask(() => child.emit("error", new Error("spawn pnpm ENOENT")));
    return child;
  });
  const { runScript } = await import("../src/install");
  await expect(runScript("pnpm", "dev", "/site")).rejects.toThrow("spawn pnpm ENOENT");
});
