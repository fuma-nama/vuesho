/**
 * The types of a Sanity Studio for the pages and the components that `sanityPlugin()` renders. They are plain objects of
 * Sanity's schema API, which `defineType()` returns unchanged, so add them to `schema.types` of the Studio.
 *
 * @module
 */

// A port of the schemas of the Sanity registry of Fumadocs (`registry/<name>.ts`). Their types are written here instead
// of imported from `@sanity/types`. pnpm would install its required peer `@types/react` where the declarations of the
// bundled Fumadocs find it, so their React nodes would be real in the type checks of this repository, and Vuesho's Vue
// nodes don't fit them: with it, the type check fails on the page tree in `vuesho` and in this package.

/** The part of Sanity's `Rule` that these schemas use. */
interface Rule {
  required(): Rule;
}

/** A field of a type of the Studio. */
interface SanityFieldDefinition {
  name: string;
  type: string;
  title?: string;
  of?: { type: string }[];
  options?: Record<string, unknown>;
  initialValue?: unknown;
  validation?: (rule: Rule) => Rule;
}

/** A type of the Studio, as `defineType()` of `sanity` takes it. */
interface SanityTypeDefinition {
  name: string;
  type: string;
  title?: string;
  description?: string;
  fields?: SanityFieldDefinition[];
  of?: { type: string }[];
  preview?: {
    select?: Record<string, string>;
    prepare?: (selection: Record<string, any>) => { title?: string; subtitle?: string };
  };
}

const makeRequired = (rule: Rule) => rule.required();

/** The Portable Text of a page and of the components that hold content. */
export const blockContent: SanityTypeDefinition = {
  title: "Content",
  name: "blockContent",
  type: "array",
  of: [
    { type: "block" },
    { type: "code" },
    { type: "image" },
    { type: "cards" },
    { type: "callout" },
    { type: "tabs" },
    { type: "accordions" },
    { type: "steps" },
    { type: "files" },
  ],
};

/** The documents of the pages, for `docType: "docs"`. */
export const docsType: SanityTypeDefinition = {
  name: "docs",
  title: "Documentation",
  type: "document",
  fields: [
    { name: "title", type: "string", validation: makeRequired },
    { name: "description", type: "string" },
    { name: "slug", type: "slug", options: { source: "title" }, validation: makeRequired },
    { name: "body", type: "blockContent" },
  ],
  preview: { select: { title: "title" } },
};

export const callout: SanityTypeDefinition = {
  name: "callout",
  type: "object",
  title: "Callout",
  fields: [
    { name: "title", title: "Title", type: "blockContent" },
    { name: "body", title: "Body", type: "blockContent" },
    {
      name: "type",
      type: "string",
      options: {
        list: [
          { title: "Info", value: "info" },
          { title: "Success", value: "success" },
          { title: "Warning", value: "warning" },
          { title: "Error", value: "error" },
          { title: "Idea", value: "idea" },
        ],
      },
    },
  ],
  preview: { select: { title: "title", subtitle: "body" } },
};

export const card: SanityTypeDefinition = {
  name: "card",
  type: "object",
  title: "Card",
  fields: [
    { name: "title", title: "Title", type: "blockContent" },
    { name: "body", title: "Body", type: "blockContent" },
    { name: "url", type: "string", title: "Link To" },
  ],
  preview: { select: { title: "title", subtitle: "body" } },
};

export const cards: SanityTypeDefinition = {
  name: "cards",
  type: "object",
  description: "The container of cards",
  title: "Cards",
  fields: [{ name: "items", title: "Items", type: "array", of: [{ type: "card" }] }],
  preview: {
    select: { items: "items" },
    prepare: ({ items = [] }) => ({ title: `${items.length} Cards` }),
  },
};

export const tab: SanityTypeDefinition = {
  name: "tab",
  type: "object",
  title: "Tab",
  fields: [
    { name: "title", title: "Title", type: "string", validation: makeRequired },
    { name: "body", title: "Body", type: "blockContent" },
  ],
  preview: { select: { title: "title", subtitle: "body" } },
};

export const tabs: SanityTypeDefinition = {
  name: "tabs",
  type: "object",
  title: "Tabs",
  fields: [{ name: "items", title: "Items", type: "array", of: [{ type: "tab" }] }],
  preview: {
    select: { items: "items" },
    prepare: ({ items = [] }) => ({ title: `${items.length} Tabs` }),
  },
};

export const accordion: SanityTypeDefinition = {
  name: "accordion",
  type: "object",
  title: "Accordion",
  fields: [
    { name: "title", title: "Title", type: "blockContent", validation: makeRequired },
    { name: "id", title: "Anchor ID", type: "string" },
    { name: "value", title: "Value", type: "string" },
    { name: "body", title: "Body", type: "blockContent" },
  ],
  preview: { select: { title: "title", subtitle: "body" } },
};

export const accordions: SanityTypeDefinition = {
  name: "accordions",
  type: "object",
  title: "Accordions",
  fields: [
    {
      name: "type",
      title: "Type",
      type: "string",
      initialValue: "single",
      options: {
        list: [
          { title: "Single", value: "single" },
          { title: "Multiple", value: "multiple" },
        ],
      },
    },
    { name: "items", title: "Items", type: "array", of: [{ type: "accordion" }] },
  ],
  preview: {
    select: { type: "type" },
    prepare: ({ type }) => ({ title: "Accordions", subtitle: type }),
  },
};

export const step: SanityTypeDefinition = {
  name: "step",
  type: "object",
  title: "Step",
  fields: [{ name: "body", title: "Body", type: "blockContent" }],
};

export const steps: SanityTypeDefinition = {
  name: "steps",
  type: "object",
  title: "Steps",
  fields: [{ name: "items", title: "Steps", type: "array", of: [{ type: "step" }] }],
  preview: {
    select: { items: "items" },
    prepare: ({ items = [] }) => ({ title: `${items.length} Steps` }),
  },
};

const fileTreeItems = [{ type: "file" }, { type: "folder" }];

export const file: SanityTypeDefinition = {
  name: "file",
  type: "object",
  title: "File",
  fields: [{ name: "name", title: "Name", type: "string", validation: makeRequired }],
  preview: { select: { title: "name" } },
};

export const folder: SanityTypeDefinition = {
  name: "folder",
  type: "object",
  title: "Folder",
  fields: [
    { name: "name", title: "Name", type: "string", validation: makeRequired },
    { name: "defaultOpen", title: "Open by default", type: "boolean", initialValue: false },
    { name: "items", title: "Items", type: "array", of: fileTreeItems },
  ],
  preview: { select: { title: "name" } },
};

export const files: SanityTypeDefinition = {
  name: "files",
  type: "object",
  title: "Files",
  fields: [{ name: "items", title: "Items", type: "array", of: fileTreeItems }],
  preview: { prepare: () => ({ title: "File Tree" }) },
};

/** Every type of this module, for `schema.types` of a Studio. */
export const schemaTypes: SanityTypeDefinition[] = [
  blockContent,
  docsType,
  callout,
  card,
  cards,
  tab,
  tabs,
  accordion,
  accordions,
  step,
  steps,
  file,
  folder,
  files,
];
