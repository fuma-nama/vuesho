// @vitest-environment jsdom
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vitest";
import { createSSRApp, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import { Image, type ImageProps } from "../../src/image/image";
import { createBlurPlaceholder } from "../../src/image/placeholder";
import { mount } from "@vuesho/testing/dom";

// Vite rewrites `new URL(path, import.meta.url)` into a URL of its server for code of the browser.
const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), "../fixtures");

const image = (props: ImageProps) => () =>
  h(Image, { src: "/a.png", alt: "A", width: 300, height: 200, ...props });

test("a placeholder is the background of the image until it loads, and a blurred one blurs `blurDataURL`", async () => {
  const html = await renderToString(
    createSSRApp(image({ placeholder: "data:image/png;base64,AA" })),
  );
  expect(html).toContain(
    'style="background-size:cover;background-position:50% 50%;background-repeat:no-repeat;background-image:url(&quot;data:image/png;base64,AA&quot;);"',
  );
  const blurred = await renderToString(
    createSSRApp(image({ placeholder: "blur", blurDataURL: "data:image/png;base64,AA" })),
  );
  expect(blurred).toContain("url(&quot;data:image/svg+xml;charset=utf-8,%3Csvg");
  expect(blurred).toContain("viewBox=&#39;0 0 300 200&#39;");
  expect(blurred).toContain("href=&#39;data:image/png;base64,AA&#39;");
  expect(await renderToString(createSSRApp(image({ placeholder: "empty" })))).not.toContain(
    "style",
  );
  await expect(renderToString(createSSRApp(image({ placeholder: "blur" })))).rejects.toThrow(
    '`placeholder: "blur"` and no `blurDataURL`',
  );
});

test("the placeholder goes once the image has loaded, also when it loaded before the app hydrated", async () => {
  const props: ImageProps = { placeholder: "data:image/png;base64,AA", class: "photo" } as never;
  const html = await renderToString(createSSRApp(image(props)));
  const server = document.createElement("div");
  server.innerHTML = html;
  const warn = vi.spyOn(console, "warn");
  const { container } = mount(createSSRApp(image(props)), server);
  const img = container.querySelector("img")!;
  expect(warn).not.toHaveBeenCalled();
  expect(img.style.backgroundImage).not.toBe("");
  img.dispatchEvent(new Event("load"));
  await vi.waitFor(() => expect(img.style.backgroundImage).toBe(""));
  expect(img.className).toBe("photo");

  // jsdom never loads an image, so this one says it has.
  const early = document.createElement("div");
  early.innerHTML = html;
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
  mount(createSSRApp(image(props)), early);
  await nextTick();
  await vi.waitFor(() => expect(early.querySelector("img")!.style.backgroundImage).toBe(""));
});

test("`createBlurPlaceholder` blurs the image shrunk to 8 pixels on its longer side, in a box 40 times that", async () => {
  const url = await createBlurPlaceholder(path.join(fixtures, "image.png"));
  expect(url).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3Csvg /);
  // The image is 3 by 2 pixels, so 8 by 5.
  expect(url).toContain("viewBox='0 0 320 200'");
  expect(url).toContain("href='data:image/png;base64,");
  expect(await createBlurPlaceholder(path.join(fixtures, "photo.gif"))).toBeUndefined();
  await expect(createBlurPlaceholder(path.join(fixtures, "missing.png"))).rejects.toThrow(
    'The placeholder of the image "',
  );
});
