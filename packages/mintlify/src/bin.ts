#!/usr/bin/env node
import { parseArgs } from "node:util";
import { convertPages } from "./convert";

const usage = `Usage: vuesho-mintlify convert [folders...]

Converts the MDX pages of a Mintlify project in the folders, \`content\` and \`snippets\` by default, into the
Markdown of Vuesho: each \`page.mdx\` becomes \`page.md\`.`;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { help: { type: "boolean", short: "h" } },
});
const [command, ...folders] = positionals;
if (values.help || command !== "convert") {
  console.log(usage);
  process.exitCode = values.help ? 0 : 1;
} else {
  const { converted, failed } = await convertPages(
    folders.length > 0 ? folders : ["content", "snippets"],
    console.warn,
  );
  const pages = converted === 1 ? "page" : "pages";
  const left = failed === 0 ? "" : `, and left ${failed} as ${failed === 1 ? "it is" : "they are"}`;
  console.log(`Converted ${converted} ${pages}${left}.`);
  if (failed > 0) process.exitCode = 1;
}
