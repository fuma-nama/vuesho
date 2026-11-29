import { expect, onTestFinished, test } from "vitest";
import { build, cli, listen } from "@vuesho/testing/cli";
import { writeProject } from "@vuesho/testing/project";
import { launchBrowser } from "@vuesho/testing/browser";

// The search of a site with only its pages and a static output, in Chrome: the dialog loads the index and the module
// of the default engine on the first search, and finds a page by a prefix, a typo, a name after a dot and Chinese.

test(
  "the dialog of a static site loads its index on the first search and finds pages, in the browser",
  { timeout: 180_000 },
  async () => {
    const root = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n\nWelcome.\n",
      "content/timers.md":
        "---\ntitle: Fake Timers\n---\n\n## Setup\n\nCall `vi.useFakeTimers()` before the test.\n",
      "content/deploy.md":
        "---\ntitle: Deploy\n---\n\nUpload the output to a static host.\n\n部署静态网站。\n",
      "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({ plugins: [vuesho()], nitro: { preset: "static" } });
`,
    });
    build(root);

    const url = await listen([cli, "preview", root]);
    const browser = await launchBrowser();
    onTestFinished(() => browser.close());
    const page = await browser.open();
    await page.goto(url.href);
    await page.waitFor(`!!document.getElementById("app").__vue_app__`, "the app to mount");

    // ⌘ K or Ctrl K opens the dialog.
    await page.evaluate(
      `window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, ctrlKey: true }))`,
    );
    await page.waitFor(`!!document.querySelector("[data-fd-search-dialog-input]")`, "the dialog");

    const search = async (query: string, result: string) => {
      await page.evaluate(`{
        const input = document.querySelector("[data-fd-search-dialog-input]");
        input.value = ${JSON.stringify(query)};
        input.dispatchEvent(new Event("input"));
      }`);
      await page.waitFor(
        `[...document.querySelectorAll('[role="option"]')].some((option) => option.textContent.includes(${JSON.stringify(result)}))`,
        `a result of "${query}"`,
      );
      return page.evaluate<string[]>(
        `[...document.querySelectorAll('[role="option"]')].map((option) => option.textContent.trim())`,
      );
    };

    expect((await search("depl", "Deploy"))[0]).toBe("Deploy");
    expect((await search("uplod", "Deploy"))[0]).toBe("Deploy");
    expect((await search("useFakeTimers", "Fake Timers"))[0]).toBe("Fake Timers");
    expect((await search("静态", "Deploy"))[0]).toBe("Deploy");

    // The index of the language and the module of the engine, loaded once.
    const loaded = await page.evaluate<string[]>(
      `performance.getEntriesByType("resource").map((entry) => new URL(entry.name).pathname)`,
    );
    expect(loaded.filter((pathname) => pathname === "/_vuesho/search/en.json")).toHaveLength(1);
    expect(page.problems).toEqual([]);
  },
);
