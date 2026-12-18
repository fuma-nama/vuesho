import { CircleHelp, House, TriangleAlert } from "@lucide/vue";
import { expect, onTestFinished, test, vi } from "vitest";
import { renderMintlifyIcon } from "../src/icons";

test("an icon of docs.json is the icon of Lucide by its name, one of its aliases, or a name of Font Awesome", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());
  const warned = new Set<string>();
  const iconOf = (name: string) => renderMintlifyIcon(name, warned)?.type;

  expect(iconOf("house")).toBe(House);
  expect(iconOf("home")).toBe(House);
  expect(iconOf("alert-triangle")).toBe(TriangleAlert);
  expect(iconOf("warning")).toBe(TriangleAlert);
  expect(iconOf("fa-circle-question")).toBe(CircleHelp);
  expect(warn).not.toHaveBeenCalled();

  expect(iconOf("icon")).toBeUndefined();
  expect(iconOf("no-such-icon")).toBeUndefined();
  expect(warn).toHaveBeenCalledTimes(2);
});
