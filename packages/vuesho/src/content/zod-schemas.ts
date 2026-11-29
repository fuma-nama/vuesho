import type { Component } from "vue";
import { z } from "zod";

// Written here rather than taken from Fumadocs, whose schema has the fields of its integrations, which their plugins
// declare in Vuesho.

const icon = z.custom<string | Component>(
  (value) =>
    typeof value === "string" ||
    typeof value === "function" ||
    (typeof value === "object" && value !== null),
  "expected a string or a component",
);
const staticParams = z.array(z.record(z.string(), z.string())).optional();

/** The fields of a meta file that Vuesho reads, as a Zod object to extend. */
export const metaSchema = z.object({
  staticParams,
  title: z.string().optional(),
  pages: z.array(z.string()).optional(),
  pagesIndex: z.string().optional(),
  description: z.string().optional(),
  root: z.union([z.boolean(), z.string()]).optional(),
  defaultOpen: z.boolean().optional(),
  collapsible: z.boolean().optional(),
  icon: icon.optional(),
});

/** The fields of a page's frontmatter that Vuesho reads, as a Zod object to extend. */
export const pageSchema = z.object({
  staticParams,
  title: z.string(),
  description: z.string().optional(),
  icon: icon.optional(),
  full: z.boolean().optional(),
  draft: z.boolean().optional(),
  date: z.union([z.string(), z.date()]).pipe(z.coerce.date()).optional(),
  layout: z.string().optional(),
  ogImage: z
    .union([
      z.object({
        url: z.string(),
        width: z.number().optional(),
        height: z.number().optional(),
        alt: z.string().optional(),
      }),
      z.strictObject({ title: z.string().optional(), description: z.string().optional() }),
    ])
    .optional(),
  noindex: z.boolean().optional(),
  colorMode: z.enum(["light", "dark", "system"]).optional(),
});
