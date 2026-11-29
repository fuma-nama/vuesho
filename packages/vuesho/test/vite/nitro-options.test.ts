import { expect, test } from "vitest";
import { mergePluginOptions } from "../../src/vite/nitro";

test("the options of the plugins apply over those of Nitro, and join its lists", () => {
  const options = { traceDeps: ["@azure/functions"], minify: false, vercel: undefined };
  mergePluginOptions(
    options,
    [
      { plugin: "og-image", options: { traceDeps: ["takumi-js*"], minify: true } },
      {
        plugin: "images",
        options: { traceDeps: ["sharp*"], vercel: { config: { images: { sizes: [640] } } } },
      },
    ],
    [],
  );
  expect(options).toEqual({
    traceDeps: ["@azure/functions", "takumi-js*", "sharp*"],
    minify: true,
    vercel: { config: { images: { sizes: [640] } } },
  });
});

test("an option that the site sets keeps its value, a list included, and an object merges one key at a time", () => {
  const options = {
    traceDeps: ["own"],
    vercel: { config: { images: { sizes: [100], domains: ["example.com"] } } },
  };
  mergePluginOptions(
    options,
    [
      {
        plugin: "images",
        options: {
          traceDeps: ["sharp*"],
          vercel: { config: { images: { sizes: [640, 750], formats: ["image/webp"] } } },
        },
      },
    ],
    // The `nitro` key of the Vite config, then `nitro.config.ts`.
    [
      { traceDeps: ["own"] },
      { vercel: { config: { images: { sizes: [100], domains: ["example.com"] } } } },
    ],
  );
  expect(options).toEqual({
    traceDeps: ["own"],
    vercel: {
      config: { images: { sizes: [100], domains: ["example.com"], formats: ["image/webp"] } },
    },
  });
});

test("a later plugin's option wins, and the lists of the plugins join", () => {
  const options = {};
  mergePluginOptions(
    options,
    [
      {
        plugin: "a",
        options: { netlify: { config: { images: { remote_images: ["a"] } } }, minify: true },
      },
      {
        plugin: "b",
        options: { netlify: { config: { images: { remote_images: ["b"] } } }, minify: false },
      },
    ],
    [],
  );
  expect(options).toEqual({
    netlify: { config: { images: { remote_images: ["a", "b"] } } },
    minify: false,
  });
});
