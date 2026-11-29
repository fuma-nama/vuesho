// @vitest-environment jsdom
import { expect, test } from "vitest";
import { createApp, h, nextTick, ref } from "vue";
import { mount } from "@vuesho/testing/dom";
import { createTestState } from "@vuesho/testing/state";
import Banner from "../src/theme/Banner.vue";
import { MINTLIFY_DATA_ROUTE, type BannerData, type FooterData } from "../src/theme/data";
import Parts from "../src/theme/Parts.vue";
import Footer from "../src/theme/Footer.vue";

// A switch of the language keeps the components of the layout, which receive the banner and the footer of the new
// language as props.
test("the banner and the footer follow the language the reader switches to", async () => {
  const colors: BannerData["colors"] = {
    light: { background: "#16A34A", text: "#ffffff" },
    dark: { background: "#4ADE80", text: "#0a0a0a" },
  };
  const banner = ref<BannerData>({ content: "Hello", dismissible: true, colors });
  const footer = ref<FooterData>({
    links: [{ header: "Resources", items: [{ label: "Blog", href: "/blog" }] }],
  });
  const app = createApp({
    render: () => [h(Banner, { banner: banner.value }), h(Footer, { footer: footer.value })],
  });
  (await createTestState()).provide(app);
  const root = mount(app).container;
  const id = () => root.querySelector("[id^='mintlify-banner-']")?.id;
  const before = id();
  expect(root.textContent).toContain("Resources");

  banner.value = {
    content: "你好",
    dismissible: true,
    colors: { ...colors, light: { background: "#d97706", text: "#ffffff" } },
  };
  footer.value = {
    links: [{ header: "资源", items: [{ label: "博客", href: "/zh/blog" }] }],
    socials: { github: "https://github.com/example" },
  };
  await nextTick();
  expect(root.textContent).toContain("你好");
  expect(root.textContent).toContain("资源");
  expect(root.textContent).not.toContain("Resources");
  expect(root.querySelector("a[aria-label='github']")).not.toBeNull();
  // The banner of another language closes on its own, and has its own colors.
  expect(id()).not.toBe(before);
  const style = root.querySelector<HTMLElement>(".mintlify-banner")!.style;
  expect(style.getPropertyValue("--mintlify-banner-light")).toBe("#d97706");
  expect(style.getPropertyValue("--mintlify-banner-dark-text")).toBe("#0a0a0a");
});

// The banner and the footer render on every page of a site that configures them, so they load with the theme.
test("the banner renders in the first render of the layout, with no chunk to load", async () => {
  const { provide } = await createTestState({
    data: {
      [MINTLIFY_DATA_ROUTE]: {
        en: {
          banner: {
            content: "Hello",
            dismissible: false,
            colors: {
              light: { background: "#16A34A", text: "#ffffff" },
              dark: { background: "#4ADE80", text: "#0a0a0a" },
            },
          },
        },
      },
    },
  });
  const app = createApp({ render: () => h(Parts, { part: "banner" }) });
  provide(app);
  const root = mount(app).container;
  expect(root.textContent).toContain("Hello");
});
