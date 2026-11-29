import { z, type output, type ZodMiniType } from "zod/mini";
import path from "node:path";
import { readFileSync } from "node:fs";
import { VueshoError } from "vuesho/config";

// The schemas of the keys of `docs.json` that the package reads, from Mintlify's schema
// (https://leaves.mintlify.com/schema/docs.json), and their types. Each object keeps the keys it doesn't list, so a
// valid `docs.json` never fails here. The two recursive types are written out, since a schema of `z.lazy` needs its
// type, as in `@fumapress/mintlify`.

const colorPair = z.looseObject({ light: z.optional(z.string()), dark: z.optional(z.string()) });

const themedAsset = z.union([z.string(), z.looseObject({ light: z.string(), dark: z.string() })]);

const icon = z.union([
  z.string(),
  z.looseObject({
    style: z.optional(z.string()),
    name: z.string(),
    library: z.optional(z.enum(["fontawesome", "lucide", "tabler"])),
  }),
]);

/** An icon by its name, or with the library it comes from. */
export type MintlifyIcon = output<typeof icon>;

export interface MintlifyGroup {
  group: string;
  pages?: MintlifyNavEntry[];
  icon?: MintlifyIcon;
  root?: string;
  tag?: string;
  expanded?: boolean;
  hidden?: boolean;
}

const group: ZodMiniType<MintlifyGroup> = z.lazy(() =>
  z.looseObject({
    group: z.string(),
    pages: z.optional(z.array(navEntry)),
    icon: z.optional(icon),
    root: z.optional(z.string()),
    tag: z.optional(z.string()),
    expanded: z.optional(z.boolean()),
    hidden: z.optional(z.boolean()),
  }),
);

const navEntry = z.union([z.string(), group]);

/** A page, as its path, or a group of pages. */
export type MintlifyNavEntry = output<typeof navEntry>;

const section = {
  pages: z.optional(z.array(navEntry)),
  groups: z.optional(z.array(group)),
  icon: z.optional(icon),
  href: z.optional(z.string()),
  hidden: z.optional(z.boolean()),
};

const menuItem = z.looseObject({ item: z.string(), ...section });
const tab = z.looseObject({ tab: z.string(), menu: z.optional(z.array(menuItem)), ...section });
const anchor = z.looseObject({ anchor: z.string(), ...section });
const dropdown = z.looseObject({ dropdown: z.string(), ...section });
const product = z.looseObject({ product: z.string(), name: z.optional(z.string()), ...section });

export type MintlifyMenuItem = output<typeof menuItem>;
export type MintlifyTab = output<typeof tab>;
export type MintlifyAnchor = output<typeof anchor>;
export type MintlifyDropdown = output<typeof dropdown>;
export type MintlifyProduct = output<typeof product>;

const banner = z.looseObject({
  content: z.string(),
  dismissible: z.optional(z.boolean()),
  type: z.optional(z.enum(["info", "warning", "critical"])),
  color: z.optional(colorPair),
});

export type MintlifyBanner = output<typeof banner>;

const container = {
  pages: z.optional(z.array(navEntry)),
  groups: z.optional(z.array(group)),
  tabs: z.optional(z.array(tab)),
  anchors: z.optional(z.array(anchor)),
  dropdowns: z.optional(z.array(dropdown)),
  products: z.optional(z.array(product)),
};

export interface MintlifyVersion {
  version: string;
  default?: boolean;
  tag?: string;
  hidden?: boolean;
  href?: string;
  pages?: MintlifyNavEntry[];
  groups?: MintlifyGroup[];
  tabs?: MintlifyTab[];
  anchors?: MintlifyAnchor[];
  dropdowns?: MintlifyDropdown[];
  products?: MintlifyProduct[];
  languages?: MintlifyLanguage[];
}

const version: ZodMiniType<MintlifyVersion> = z.lazy(() =>
  z.looseObject({
    version: z.string(),
    default: z.optional(z.boolean()),
    tag: z.optional(z.string()),
    hidden: z.optional(z.boolean()),
    href: z.optional(z.string()),
    ...container,
    languages: z.optional(z.array(language)),
  }),
);

const footer = z.looseObject({
  socials: z.optional(z.record(z.string(), z.string())),
  links: z.optional(
    z.array(
      z.looseObject({
        header: z.optional(z.string()),
        items: z.array(z.looseObject({ label: z.string(), href: z.string() })),
      }),
    ),
  ),
});

export type MintlifyFooter = output<typeof footer>;

const navbarLink = z.looseObject({
  label: z.optional(z.string()),
  href: z.string(),
  type: z.optional(z.string()),
  icon: z.optional(icon),
});

export type MintlifyNavbarLink = output<typeof navbarLink>;

const navbar = z.looseObject({
  links: z.optional(z.array(navbarLink)),
  primary: z.optional(
    z.looseObject({
      type: z.enum(["button", "github", "discord"]),
      label: z.optional(z.string()),
      href: z.string(),
    }),
  ),
});

export type MintlifyNavbar = output<typeof navbar>;

const language = z.looseObject({
  language: z.string(),
  default: z.optional(z.boolean()),
  hidden: z.optional(z.boolean()),
  href: z.optional(z.string()),
  ...container,
  versions: z.optional(z.array(version)),
  banner: z.optional(banner),
  footer: z.optional(footer),
  navbar: z.optional(navbar),
});

export type MintlifyLanguage = output<typeof language>;

const navigation = z.looseObject({
  global: z.optional(
    z.looseObject({
      tabs: z.optional(z.array(tab)),
      anchors: z.optional(z.array(anchor)),
      dropdowns: z.optional(z.array(dropdown)),
      languages: z.optional(z.array(language)),
      versions: z.optional(z.array(version)),
      products: z.optional(z.array(product)),
    }),
  ),
  ...container,
  menu: z.optional(z.array(menuItem)),
  languages: z.optional(z.array(language)),
  versions: z.optional(z.array(version)),
});

export type MintlifyNavigation = output<typeof navigation>;

const redirect = z.looseObject({
  source: z.string(),
  destination: z.string(),
  permanent: z.optional(z.boolean()),
});

export type MintlifyRedirect = output<typeof redirect>;

const apiSource = z.union([
  z.string(),
  z.looseObject({ source: z.string(), directory: z.optional(z.string()) }),
]);

const font = z.looseObject({
  family: z.string(),
  weight: z.optional(z.number()),
  source: z.optional(z.string()),
  format: z.optional(z.enum(["woff", "woff2"])),
});

export type MintlifyFont = output<typeof font>;

const fonts = z.union([font, z.looseObject({ heading: z.optional(font), body: z.optional(font) })]);

export type MintlifyFonts = output<typeof fonts>;

const integrations = z.looseObject({
  amplitude: z.optional(z.looseObject({ apiKey: z.string() })),
  clarity: z.optional(z.looseObject({ projectId: z.string() })),
  fathom: z.optional(z.looseObject({ siteId: z.string() })),
  ga4: z.optional(z.looseObject({ measurementId: z.string() })),
  gtm: z.optional(z.looseObject({ tagId: z.string() })),
  heap: z.optional(z.looseObject({ appId: z.string() })),
  hotjar: z.optional(z.looseObject({ hjid: z.string(), hjsv: z.string() })),
  intercom: z.optional(z.looseObject({ appId: z.string() })),
  koala: z.optional(z.looseObject({ publicApiKey: z.string() })),
  logrocket: z.optional(z.looseObject({ appId: z.string() })),
  mixpanel: z.optional(
    z.looseObject({
      projectToken: z.string(),
      region: z.optional(z.enum(["us", "eu", "in"])),
    }),
  ),
  pirsch: z.optional(z.looseObject({ id: z.string() })),
  plausible: z.optional(z.looseObject({ domain: z.string(), server: z.optional(z.string()) })),
  posthog: z.optional(z.looseObject({ apiKey: z.string(), apiHost: z.optional(z.string()) })),
  segment: z.optional(z.looseObject({ key: z.string() })),
});

export type MintlifyIntegrations = output<typeof integrations>;

const docsJson = z.looseObject({
  name: z.string(),
  description: z.optional(z.string()),
  colors: z.looseObject({ primary: z.string(), light: z.optional(z.string()) }),
  navigation,
  logo: z.optional(
    z.union([
      z.string(),
      z.looseObject({ light: z.string(), dark: z.string(), href: z.optional(z.string()) }),
    ]),
  ),
  favicon: z.optional(themedAsset),
  appearance: z.optional(
    z.looseObject({
      default: z.optional(z.enum(["system", "light", "dark"])),
      strict: z.optional(z.boolean()),
    }),
  ),
  background: z.optional(
    z.looseObject({ image: z.optional(themedAsset), color: z.optional(colorPair) }),
  ),
  navbar: z.optional(navbar),
  footer: z.optional(footer),
  banner: z.optional(banner),
  redirects: z.optional(z.array(redirect)),
  api: z.optional(
    z.looseObject({
      openapi: z.optional(z.union([apiSource, z.array(apiSource)])),
      asyncapi: z.optional(z.union([apiSource, z.array(apiSource)])),
      playground: z.optional(z.looseObject({ proxy: z.optional(z.boolean()) })),
    }),
  ),
  fonts: z.optional(fonts),
  search: z.optional(z.looseObject({ prompt: z.optional(z.string()) })),
  seo: z.optional(
    z.looseObject({
      metatags: z.optional(z.record(z.string(), z.string())),
      indexing: z.optional(z.enum(["navigable", "all"])),
    }),
  ),
  errors: z.optional(
    z.looseObject({
      404: z.optional(
        z.looseObject({
          redirect: z.optional(z.boolean()),
          title: z.optional(z.string()),
          description: z.optional(z.string()),
        }),
      ),
    }),
  ),
  metadata: z.optional(z.looseObject({ timestamp: z.optional(z.boolean()) })),
  integrations: z.optional(integrations),
});

/** The keys of `docs.json` that the package reads. The others stay in the object as they are. */
export type MintlifyDocsJson = output<typeof docsJson>;

export interface ReadMintlifyDocsOptions {
  /**
   * The path of `docs.json`, from `root`.
   * @defaultValue "docs.json"
   */
  path?: string;
  /**
   * The project folder, which every `$ref` in `docs.json` must stay inside.
   *
   * @defaultValue the folder the site runs in
   */
  root?: string;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function readJson(file: string, onRead?: (file: string) => void): unknown {
  onRead?.(file);
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Replaces each `$ref` with the JSON file it names, merged with the keys next to it, as Mintlify reads it. */
function resolveRefs(
  value: unknown,
  dir: string,
  root: string,
  stack: Set<string>,
  onRead?: (file: string) => void,
): unknown {
  if (Array.isArray(value)) return value.map((item) => resolveRefs(item, dir, root, stack, onRead));
  if (!isObject(value)) return value;

  if (typeof value.$ref === "string") {
    const file = path.resolve(dir, value.$ref);
    const relative = path.relative(root, file);
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new VueshoError(
        `The $ref "${value.$ref}" of docs.json leads outside the project, to ${file}: keep the files it references in ${root}.`,
      );
    }
    if (stack.has(file)) {
      throw new VueshoError(`The $ref of docs.json to ${file} references itself.`);
    }

    stack.add(file);
    const referenced = resolveRefs(readJson(file, onRead), path.dirname(file), root, stack, onRead);
    stack.delete(file);

    const { $ref: _, ...siblings } = value;
    if (!isObject(referenced)) return referenced;

    return resolveRefs({ ...referenced, ...siblings }, dir, root, stack, onRead);
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      resolveRefs(child, dir, root, stack, onRead),
    ]),
  );
}

/**
 * Reads `docs.json` of a Mintlify project, with the JSON files that its `$ref` keys reference, and validates the keys
 * that this package reads. `onRead` is called with each file it reads.
 */
export function readMintlifyDocs(
  options: ReadMintlifyDocsOptions = {},
  onRead?: (file: string) => void,
): MintlifyDocsJson {
  const root = path.resolve(options.root ?? process.cwd());
  const file = path.resolve(root, options.path ?? "docs.json");
  const resolved = resolveRefs(readJson(file, onRead), path.dirname(file), root, new Set(), onRead);

  // A problem fails with its key.
  const result = docsJson.safeParse(resolved);
  if (result.success) return result.data;

  const issues = result.error.issues.map((issue) => `- ${issue.path.join(".")}: ${issue.message}`);
  throw new VueshoError(`It isn't a valid docs.json of Mintlify:\n${issues.join("\n")}`, { file });
}

/**
 * Reads `docs.json` with the documents of `api.openapi` or `api.asyncapi`: a URL as it is, and a path from the root of
 * the project. Without any, it fails, unless the site gives the documents in `input`. `onRead` is called with each file
 * it reads.
 */
export function readApiDocuments(
  kind: "openapi" | "asyncapi",
  options: ReadMintlifyDocsOptions & { input?: unknown },
  onRead: (file: string) => void,
): { docs: MintlifyDocsJson; input: string[] } {
  const root = path.resolve(options.root ?? process.cwd());
  const docs = readMintlifyDocs({ path: options.path, root }, onRead);
  const sources = docs.api?.[kind] ?? [];

  const input: string[] = [];
  for (const entry of Array.isArray(sources) ? sources : [sources]) {
    const source = typeof entry === "string" ? entry : entry.source;
    input.push(/^https?:\/\//.test(source) ? source : path.resolve(root, source));
  }

  if (input.length === 0 && !options.input) {
    throw new VueshoError(`docs.json has no \`api.${kind}\`: list the documents in \`input\`.`);
  }

  return { docs, input };
}
