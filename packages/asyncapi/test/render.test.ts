import { describe, expect, test } from "vitest";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createSite } from "vuesho/config";
import { TranslationProvider } from "vuesho/ui/translate";
import { serve } from "@vuesho/testing/serve";
import { asyncapiPlugin, createAsyncAPI } from "../src";
import { createAsyncAPIPage } from "../src/ui";
import { DirectionIcon } from "../src/ui/components/direction";
import { chat } from "./fixtures/chat";
import { renderPage } from "./render";

const Page = createAsyncAPIPage();
const comments = (html: string) => html.replace(/<!--[^>]*-->/g, "");

async function siteOf() {
  const asyncapi = createAsyncAPI({ input: { chat } });
  return serve(createSite(await asyncapi.staticSource()).plugins(asyncapiPlugin()));
}

describe("the page", async () => {
  const html = await renderPage(
    Page,
    { document: "chat", operations: [{ id: "onSaid", action: "send" }], showDescription: true },
    chat,
  );

  test("an operation shows which way its messages go, its address and its server", () => {
    expect(html).toContain('title="Chat sends these messages to you"');
    expect(comments(html)).toContain(">Receive</span>");
    expect(comments(html)).toContain(
      '<span class="text-fd-muted-foreground">/</span>rooms<span class="text-fd-muted-foreground">/</span><span class="rounded-md bg-fd-primary/10 px-1 text-fd-primary">{roomId}</span>',
    );
    expect(html).toContain("ws://localhost:8080");
  });

  test("the descriptions render from Markdown, and their HTML and expressions stay text", () => {
    expect(html).toContain("Receives <strong>what is said</strong>.");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; by {{ owner }}.");
    expect(html).not.toContain("<script>alert(1)");
  });

  test("a parameter with a location has the note of its location, with the location as code", () => {
    expect(comments(html)).toContain(
      "<p>Its value is at <code>$message.payload#/room</code> of messages.</p>",
    );
  });

  test("a single message starts open, with its example and code samples", () => {
    expect(html).toContain('id="messages.said"');
    expect(html).toContain("Someone said something.");
    expect(html).toContain("Code Sample");
    // The server renders the code sample highlighted, so its text is in the spans of its tokens.
    expect(html.replace(/<[^>]*>/g, "")).toContain("const socket = new WebSocket(");
  });
});

test("the icon of the page tree is the `DirectionIcon` of the UI", async () => {
  const get = await siteOf();
  const site = await get.siteData();
  const names = Object.fromEntries(
    (site.tree.data as { children: { url: string; name: string }[] }).children.map((page) => [
      page.url,
      page.name,
    ]),
  );
  // The UI reads its texts from the translations of the app.
  const icon = (action: "send" | "receive") =>
    renderToString(
      h(TranslationProvider, { translations: {} }, () =>
        h(DirectionIcon, { action, class: "ms-auto text-[0.6875rem]" }),
      ),
    );

  expect(comments(names["/onSaid"]!)).toBe(`On said ${comments(await icon("send"))}`);
  expect(comments(names["/say"]!)).toBe(`Say ${comments(await icon("receive"))}`);
});
