import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, onTestFinished, test } from "vitest";
import { cli, listen } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";
import { launchBrowser } from "@vuesho/testing/browser";

const pkg = fileURLToPath(new URL("../..", import.meta.url));

const counter = (color: string) => `<script setup lang="ts">
import { ref } from "vue";

defineProps<{ label: string }>();

const count = ref(0);
</script>

## Counter {{ label }}

<button :class="['counter', label]" @click="count++">{{ label }}: {{ count }}</button>

<div class="box">Inside</div>

<style scoped>
.box { color: ${color}; }
</style>
`;

test(
  "each include is a component of its own, with its state, the ids from its props and a scoped style, and an edit of its style shows in the open page",
  { timeout: 180_000 },
  async () => {
    expect(existsSync(path.join(pkg, "dist/cli.js")), "build the package first: pnpm build").toBe(
      true,
    );
    const root = await writeProject({
      "content/index.md":
        '---\ntitle: Home\n---\n\n<include label="first">./_counter.md</include>\n\n<include label="second">./_counter.md</include>\n\n<div class="box outside">Outside</div>\n',
      "content/_counter.md": counter("rgb(255, 0, 0)"),
    });
    const allow = JSON.stringify([root, path.resolve(pkg, "../..")]);
    writeFileSync(
      path.join(root, "vite.config.mjs"),
      `import vuesho from "vuesho/vite";\n\nexport default { plugins: [vuesho()], server: { fs: { allow: ${allow} } } };\n`,
    );
    const url = await listen([cli, "dev", root]);
    const browser = await launchBrowser();
    onTestFinished(() => browser.close());
    const page = await browser.open();
    await page.addInitScript(`document.addEventListener("readystatechange", () => {
      if (document.readyState === "interactive") window.__server = document.querySelector(".counter.first");
    });`);
    const color = (selector: string) =>
      page.evaluate<string>(
        `getComputedStyle(document.querySelector(${JSON.stringify(selector)})).color`,
      );

    await page.goto(url.href);
    await page.waitFor(`!!document.getElementById("app").__vue_app__`, "the app to mount");
    expect(
      await page.evaluate(
        "!!window.__server && document.querySelector('.counter.first') === window.__server",
      ),
    ).toBe(true);
    await page.click(".counter.first");
    await page.waitForText(".counter.first", "first: 1");
    expect(
      await page.evaluate<string>(`document.querySelector(".counter.second").textContent`),
    ).toBe("second: 0");
    expect(
      await page.evaluate(
        `[...document.querySelectorAll("h2")].map((heading) => heading.id).filter((id) => id.startsWith("counter"))`,
      ),
    ).toEqual(["counter-first", "counter-second"]);
    expect(await color(".box:not(.outside)")).toBe("rgb(255, 0, 0)");
    expect(await color(".box.outside")).not.toBe("rgb(255, 0, 0)");
    expect(page.problems).toEqual([]);

    await page.evaluate("window.__open = true");
    writeFileSync(path.join(root, "content/_counter.md"), counter("rgb(0, 0, 255)"));
    await page.waitFor(
      `getComputedStyle(document.querySelector(".box:not(.outside)")).color === "rgb(0, 0, 255)"`,
      "the new color",
    );
    expect(await page.evaluate("window.__open === true")).toBe(true);
    expect(page.problems).toEqual([]);
  },
);
