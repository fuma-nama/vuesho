import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/**
 * Drives headless Chrome over the DevTools protocol with Node's own WebSocket, so a test can check a built site in a
 * browser. It needs nothing but Chrome or Chromium, at the path `CHROME` names or at the usual install path.
 */

export interface Page {
  /** The console's warnings and errors and the page's uncaught exceptions, in order. A test may clear them. */
  problems: string[];
  addInitScript(source: string): Promise<void>;
  /** Loads a URL as a new document and waits for its `load` event. */
  goto(url: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  /** Waits until an expression in the page is truthy, and fails with `what` after 10 seconds. */
  waitFor(expression: string, what: string): Promise<void>;
  text(selector: string): Promise<string | null>;
  /** Waits until the element a selector matches has this text, or, with `null`, until no element matches. */
  waitForText(selector: string, text: string | null): Promise<void>;
  /** Clicks the center of the element a selector matches through the browser's input, as a user does. */
  click(selector: string): Promise<void>;
}

export interface Browser {
  open(): Promise<Page>;
  close(): Promise<void>;
}

interface Message {
  id?: number;
  method?: string;
  params?: any;
  result?: any;
  error?: unknown;
  sessionId?: string;
}

const TIMEOUT = 10_000;

/**
 * The errors of the DevTools protocol for an evaluation whose context went away: the messages of V8's inspector when
 * the page's context was destroyed or replaced, and of Chrome when the page navigated.
 */
const CONTEXT_GONE =
  /Execution context was destroyed|Cannot find context with specified id|Inspected target navigated or closed/;

export async function launchBrowser(): Promise<Browser> {
  const profile = mkdtempSync(path.join(tmpdir(), "vuesho-chrome-"));

  // Chrome or Chromium, at the path `CHROME` names or at the usual install path.
  let chrome = process.env.CHROME;
  if (chrome !== undefined && !existsSync(chrome)) {
    throw new Error(`CHROME is "${chrome}", which doesn't exist.`);
  }
  if (chrome === undefined) {
    let paths: string[];
    if (process.platform === "darwin") {
      const apps = [
        "Google Chrome.app/Contents/MacOS/Google Chrome",
        "Chromium.app/Contents/MacOS/Chromium",
      ];
      paths = ["/Applications", path.join(homedir(), "Applications")].flatMap((dir) =>
        apps.map((app) => path.join(dir, app)),
      );
    } else if (process.platform === "win32") {
      const dirs = [
        process.env.PROGRAMFILES,
        process.env["PROGRAMFILES(X86)"],
        process.env.LOCALAPPDATA,
      ];
      paths = dirs
        .filter((dir) => dir !== undefined)
        .flatMap((dir) => [
          path.join(dir, "Google/Chrome/Application/chrome.exe"),
          path.join(dir, "Chromium/Application/chrome.exe"),
        ]);
    } else {
      paths = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]
        .map((name) => `/usr/bin/${name}`)
        .concat("/snap/bin/chromium");
    }

    chrome = paths.find((file) => existsSync(file));
    if (!chrome) {
      throw new Error(
        `This test runs a site in Chrome or Chromium, and none is installed at ${paths.join(", ")}: install one, or set CHROME to its executable.`,
      );
    }
  }

  const proc = spawn(chrome, [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    // Chrome's sandbox needs user namespaces, which recent Ubuntu denies to unprivileged users like CI runners.
    ...(process.platform === "linux" ? ["--no-sandbox"] : []),
    "about:blank",
  ]);
  const exited = once(proc, "exit");

  const url = await new Promise<string>((resolve, reject) => {
    let output = "";
    proc.stderr.on("data", (data: Buffer) => {
      output += data;
      const match = output.match(/DevTools listening on (ws:\S+)/);
      if (match) resolve(match[1]!);
    });
    proc.once("error", reject);
    proc.once("exit", () => reject(new Error(`Chrome exited before it listened:\n${output}`)));
  });

  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  // The requests that wait for their answers, by their ids, and the listeners of the events.
  let last = 0;
  const pending = new Map<
    number,
    { resolve: (value: any) => void; reject: (error: Error) => void }
  >();
  const listeners = new Set<(message: Message) => void>();
  ws.addEventListener("message", (event) => {
    const message: Message = JSON.parse(String(event.data));
    const request = message.id === undefined ? undefined : pending.get(message.id);
    if (!request) {
      for (const listener of listeners) listener(message);
      return;
    }

    pending.delete(message.id!);
    if (message.error) request.reject(new Error(JSON.stringify(message.error)));
    else request.resolve(message.result);
  });

  const send = (method: string, params: object = {}, sessionId?: string) =>
    new Promise<any>((resolve, reject) => {
      const id = ++last;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });

  async function open(): Promise<Page> {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const call = (method: string, params?: object) => send(method, params, sessionId);

    const problems: string[] = [];
    let loaded: (() => void) | undefined;
    listeners.add(({ method, params, sessionId: from }) => {
      if (from !== sessionId) return;

      if (method === "Page.loadEventFired") loaded?.();
      else if (
        method === "Runtime.consoleAPICalled" &&
        ["warning", "error", "assert"].includes(params.type)
      ) {
        const args = params.args.map((arg: any) => arg.value ?? arg.description ?? arg.type);
        problems.push(`console.${params.type}: ${args.join(" ")}`);
      } else if (method === "Runtime.exceptionThrown") {
        const { exception, text } = params.exceptionDetails;
        problems.push(`exception: ${exception?.description ?? text}`);
      } else if (
        method === "Log.entryAdded" &&
        ["warning", "error"].includes(params.entry.level) &&
        // The browser requests the favicon by itself, and a site without one answers with an error.
        !params.entry.url?.endsWith("/favicon.ico")
      ) {
        problems.push(`${params.entry.level}: ${params.entry.text} ${params.entry.url ?? ""}`);
      }
    });
    await Promise.all([call("Runtime.enable"), call("Log.enable"), call("Page.enable")]);

    async function evaluate<T>(expression: string): Promise<T> {
      const { result, exceptionDetails } = await call("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) {
        throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      }

      return result.value;
    }

    async function waitFor(expression: string, what: string) {
      const end = Date.now() + TIMEOUT;
      for (;;) {
        // A navigation replaces the context of the page, which fails an evaluation that runs meanwhile. Any other error
        // is one of the expression, so it fails the wait.
        const value = await evaluate(expression).catch((error: Error) => {
          if (CONTEXT_GONE.test(error.message)) return false;
          throw error;
        });
        if (value) return;

        if (Date.now() > end) throw new Error(`Waited ${TIMEOUT / 1000}s for ${what}`);
        await delay(50);
      }
    }

    const createTextQuery = (selector: string) =>
      `(document.querySelector(${JSON.stringify(selector)})?.textContent ?? null)`;

    return {
      problems,
      async addInitScript(source) {
        await call("Page.addScriptToEvaluateOnNewDocument", { source });
      },
      async goto(url) {
        const done = new Promise<void>((resolve) => (loaded = resolve));
        await call("Page.navigate", { url });
        await done;
      },
      evaluate,
      waitFor,
      text: (selector) => evaluate(createTextQuery(selector)),
      async waitForText(selector, text) {
        try {
          await waitFor(
            `${createTextQuery(selector)} === ${JSON.stringify(text)}`,
            `the text of ${selector}`,
          );
        } catch {
          const actual = await evaluate(createTextQuery(selector));
          throw new Error(
            `Waited for the text of ${selector} to be ${JSON.stringify(text)}, and it is ${JSON.stringify(actual)}`,
          );
        }
      },
      async click(selector) {
        const center = await evaluate<{ x: number; y: number } | null>(`(() => {
          const element = document.querySelector(${JSON.stringify(selector)});
          if (!element) return null;
          element.scrollIntoView({ block: "center" });
          const box = element.getBoundingClientRect();
          return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        })()`);
        if (!center) throw new Error(`No element matches ${selector}`);

        for (const type of ["mousePressed", "mouseReleased"]) {
          await call("Input.dispatchMouseEvent", {
            type,
            ...center,
            button: "left",
            clickCount: 1,
          });
        }
      },
    };
  }

  return {
    open,
    async close() {
      ws.close();
      proc.kill();
      await exited;
      // Chrome's helper processes may still write to the profile after the main process has exited.
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };
}
