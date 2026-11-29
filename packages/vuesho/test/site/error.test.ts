import { expect, test } from "vitest";
import { getErrorDetail, getErrorMessage, VueshoError } from "../../src/site/error";
import { MarkdownError } from "../../src/markdown/compile";

// The build bundles the error type into several entries, like the Vite plugin and the server, so an error made by one
// copy must count as an error of Vuesho in the others.

test("an error of another copy of the module is an error of Vuesho", async () => {
  // @ts-expect-error: a second copy of the module, by another id
  const other: typeof import("../../src/site/error") = await import("../../src/site/error.ts?copy");
  expect(other.VueshoError).not.toBe(VueshoError);
  const error = new other.VueshoError("It fails", { file: "content/a.md", line: 3, column: 5 });
  expect(error).toBeInstanceOf(VueshoError);
  expect(new VueshoError("It fails")).toBeInstanceOf(other.VueshoError);
  expect(getErrorDetail(error)).toBe("content/a.md:3:5: It fails");
  expect(getErrorMessage(error)).toBe("It fails");
  expect(new Error("[Vuesho] It fails")).not.toBeInstanceOf(VueshoError);
  expect({ reason: "It fails" }).not.toBeInstanceOf(VueshoError);
  expect(null).not.toBeInstanceOf(VueshoError);
});

test("the problems of a page are an error of Vuesho, and another error of Vuesho is not one", () => {
  const problems = new MarkdownError([
    { code: "E-INCLUDE", message: "No file", offset: 0, file: "a.md", line: 1, column: 2 },
  ]);
  expect(problems).toBeInstanceOf(VueshoError);
  expect(problems.message).toBe("[Vuesho] a.md:1:2: No file (E-INCLUDE)");
  expect(getErrorDetail(problems)).toBe("a.md:1:2: No file (E-INCLUDE)");
  expect(new VueshoError("It fails")).not.toBeInstanceOf(MarkdownError);
});
