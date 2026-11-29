import {
  h,
  type App,
  type Component,
  type FunctionalComponent,
  type MaybeRefOrGetter,
  type VNodeChild,
} from "vue";
import { useAppState } from "./composables";
import type { AppLayoutProps } from "./layout-props";
import type { Router } from "./router";
import type {
  LayoutName,
  LayoutSource,
  PageOf,
  Site,
  SiteBodies,
  SitePageType,
  SiteViewName,
  ViewPageOf,
} from "../site/site";
import type { PluginTypes } from "../site/plugin";
import type { Awaitable, Jsonify } from "../site/types";
import type { HeadTag } from "../site/head";
import { VueshoError } from "../site/error";

/**
 * A component that accepts the props `P`. TypeScript can only check it where the props are a parameter: the `setup` of
 * a `.vue` file or of the options of `defineComponent()`, or a functional component.
 */
type Accepts<P> =
  | { setup?: (props: P, ctx: never) => unknown }
  | ((props: P, ctx: never) => VNodeChild);

/**
 * A layout of content pages or the component of a view, which receives the page as its prop `page`. It can be a
 * function that imports it, like `() => import("./BlogPost.vue")`, so only the pages that render it load its code.
 */
type PageComponent<Page> =
  | Accepts<{ page: Page }>
  | (() => Promise<Accepts<{ page: Page }> | { default: Accepts<{ page: Page }> }>);

/**
 * The component of a body of a plugin, which receives the props of the body and renders the content of a page inside
 * its layout. It can be a function that imports it, so only the pages that render it load its code.
 */
type BodyComponent<Props> = PropsComponent<Props>;

/** The components of the bodies `B`, each typed with the props of its body. */
type BodyComponents<B> = { [K in keyof B & string]: BodyComponent<Jsonify<B[K]>> };

type PropsComponent<P> =
  | AcceptsProps<AllKeys<P>>
  | (() => Promise<AcceptsProps<AllKeys<P>> | { default: AcceptsProps<AllKeys<P>> }>);

/**
 * A component that accepts the props `P`, where the component can give a prop a default. Its `setup` receives such a
 * prop as never `undefined`, and also the props of its own that have a default, like `components`, so the props `P`
 * aren't assignable to those of its `setup`. `setup` is a method here, which TypeScript checks bivariantly
 * (https://www.typescriptlang.org/tsconfig/#strictFunctionTypes), so the props of the `setup` assignable to `P` fit
 * too. A prop of another type is still an error, while a required prop that `P` lacks isn't.
 */
type AcceptsProps<P> =
  | { setup?(props: P, ctx: never): unknown }
  | ((props: P, ctx: never) => VNodeChild);

/** Every key of `P`, with an optional one as `undefined`, which is how `setup` receives the props of a component. */
type AllKeys<P> = { [K in keyof Required<P>]: P[K] };

/**
 * The slots that `slots` of a theme can fill, by name, each with its kind: `"add"` for a slot that adds to a place, which
 * renders every component it gets, `"replace"` for a slot that replaces a part, which renders the last one, and `"wrap"`
 * for a slot that wraps a part, whose components nest around it with the last one outermost. These are the slots of
 * the root component, and the module that renders other slots declares them by declaration merging, as the layouts of
 * `vuesho/layouts` do. A layout of the site can too:
 * `declare module "vuesho/client" { interface ThemeSlots { "aside-ads": "add" } }`.
 */
export interface ThemeSlots {
  /** Above every page. */
  "layout-top": "add";
  /** Below every page. */
  "layout-bottom": "add";
  /** The dialog of the search, which a search plugin brings. */
  "search-dialog": "replace";
  /** The footer of the search dialog, after its tags, like the name of a search service. */
  "search-footer": "add";
  /**
   * The images of the UI, like those of Markdown, in place of `Image` of `vuesho/client`. The component receives their
   * props and attributes, like `src`, `sizes` and `preload`.
   */
  image: "replace";
}

/**
 * The slots of the layouts of `vuesho/layouts`, by name, each with its kind. A layout declares its own in `ThemeSlots`,
 * so a site's program has those of the layouts it imports. A plugin doesn't know which layouts the site uses, so the
 * theme of a plugin can fill every slot of these. They are written out, since composing them would repeat how each
 * layout composes its own from the slots of the UI. `test/site/types.test.ts` checks that they are those the layouts declare.
 */
export interface BuiltInLayoutSlots {
  "sidebar-banner": "add";
  "sidebar-footer": "add";
  "toc-header": "add";
  "toc-footer": "add";
  "page-actions": "add";
  "page-bottom": "add";
  "page-content": "wrap";
  "nav-title": "replace";
  "color-mode-switch": "replace";
  "search-trigger-sm": "replace";
  "search-trigger-full": "replace";
  "language-select": "replace";
  "language-select-text": "replace";
  "layout-container": "replace";
  header: "replace";
  actions: "replace";
  sidebar: "replace";
  "sidebar-trigger": "replace";
  "sidebar-collapse-trigger": "replace";
  "sidebar-drawer": "replace";
  "page-container": "replace";
  toc: "replace";
  "toc-popover": "replace";
  "toc-dropdown": "replace";
  footer: "replace";
  breadcrumb: "replace";
}

/**
 * A component of a slot that replaces a part. A list is assignable to `Component`, since the options of a component are
 * all optional, so a list is told apart by its iterator.
 */
type OneComponent = Component & { readonly [Symbol.iterator]?: never };

type SlotKind = "add" | "replace" | "wrap";

/** The components of the slots `S`: one for a slot that replaces a part, and one or a list for the others. */
type SlotComponents<S> = {
  [K in keyof S]?: S[K] extends "replace" ? OneComponent : Component | readonly Component[];
};

/** The names of the slots of a kind. A slot declared as `unknown` is of every kind. */
export type ThemeSlotName<Kind extends SlotKind> = {
  [K in keyof ThemeSlots]-?: ThemeSlots[K] extends Exclude<SlotKind, Kind> ? never : K;
}[keyof ThemeSlots];

/**
 * The UI of a site: the layouts, views and bodies that render its pages, and what goes around every page. A theme
 * module default-exports it, and it runs on the server and in the browser.
 */
export interface Theme {
  /**
   * The themes this one builds on, like the default theme. `layouts`, `views` and `bodies` merge with this theme's
   * entries winning, `head` lists are joined, every `enhanceApp` runs in order, this theme's `layoutProps` win, and
   * `Root`, `NotFound` and `ServerError` are replaced. In a list, a later theme wins over an earlier one. The site's
   * theme also builds on its plugins' themes, after those in `extends`.
   */
  extends?: Theme | readonly Theme[];
  /** The root component, around every page in the app, custom pages included. Its default slot is the page. */
  Root?: Component;
  /**
   * Renders a URL that has no page. It can be a function that imports it, like `() => import("./NotFound.vue")`, so
   * only a URL without a page loads its code.
   */
  NotFound?: Component | (() => Promise<Component | { default: Component }>);
  /**
   * Renders a page that failed to render on a server, which answers with status 500, in place of the page and with the
   * not found page's page data. It can be a function that imports it, like `NotFound`.
   */
  ServerError?: Component | (() => Promise<Component | { default: Component }>);
  /**
   * Layouts for content pages, by name. A content page renders with the layout its `layout` names, or else its source
   * key's, or else `default`.
   */
  layouts?: Record<string, PageComponent<never>>;
  /** The component for each plugin view, by view name. */
  views?: Record<string, PageComponent<never>>;
  /**
   * The component for each plugin body, by type. A body is data a plugin gives for the theme to render: a page's
   * content, like a Notion page's blocks, which the layout renders as `page.Content`, or a component the server renders
   * alone to HTML with the context's `getBodyHtml()`, like a page's Open Graph image. A function that imports it keeps
   * it out of the chunks of pages that don't render it.
   */
  bodies?: Record<string, BodyComponent<never>>;
  /**
   * Components for the slots of the root component and the layouts, by slot name. A slot that adds to a place takes one
   * or a list, rendered in order. A slot that replaces a part takes one, renders the last theme's, and receives the
   * part's props. A slot that wraps a part takes one or a list, each receiving the part as its default slot, with the
   * last one outermost. Each is an ordinary component, which reads the page with `usePage()`.
   */
  slots?: SlotComponents<ThemeSlots>;
  /**
   * Head tags for every page, like a script that runs before the first paint. A URL is the one the browser requests,
   * like an imported file's URL, so a file in `public/` is `import.meta.env.BASE_URL` followed by its path.
   */
  head?: HeadTag[];
  /**
   * Registers Vue plugins and router hooks before the app loads its first page, on the server and in the browser. The
   * app awaits it, so it can import a module first.
   */
  enhanceApp?: (ctx: { app: App; router: Router }) => Awaitable<void>;
  /**
   * Gives the layouts props from the app, for state that lives in the browser, like whether a chat is open. It runs
   * once per app, after `enhanceApp` and in the app's context, so it can `inject()` what `enhanceApp` provided. It
   * returns the props, or a ref or getter for them, which the layouts follow. They apply over the server's layout
   * props.
   */
  layoutProps?: (ctx: { app: App; router: Router }) => MaybeRefOrGetter<AppLayoutProps>;
}

export interface PluginThemeEntry {
  plugin: string;
  module: string;
  theme: Theme;
}

type SourceKey<A extends Site<any, any>> = Exclude<SitePageType<A>, SiteViewName<A>>;

type NamedLayout<A extends Site<any, any>> = string extends LayoutName<A> ? never : LayoutName<A>;

type LayoutPages<A extends Site<any, any>, K> =
  | (K extends "default" ? PageOf<A, SourceKey<A>> : never)
  | (K extends SourceKey<A> ? PageOf<A, K> : never)
  | (K extends NamedLayout<A> ? PageOf<A, Extract<LayoutSource<A, K>, SitePageType<A>>> : never);

/**
 * The layouts of the content pages of a site, each typed with the pages it renders. The keys are `default`, the source
 * keys, and the names that the schemas of the content allow for `layout`. When `layout` is any string, as with the
 * built-in schema, any other name is a key too.
 */
type ThemeLayouts<A extends Site<any, any>> = {
  [K in "default" | Exclude<SourceKey<A>, undefined> | NamedLayout<A>]?: PageComponent<
    LayoutPages<A, K>
  >;
} & (string extends LayoutName<A> ? Record<string, unknown> : {});

/** Without names, the map allows no key, since `{}` would accept any key. */
type Named<M> = [keyof M] extends [never] ? Record<string, never> : M;

/**
 * The components of the views of the plugins of a site, each typed with the pages of its view. They come from the theme
 * of each plugin, and a site can give its own.
 */
type ThemeViews<A extends Site<any, any>> = Named<{
  [K in SiteViewName<A>]?: PageComponent<PageOf<A, K>>;
}>;

/**
 * The components of the bodies that the plugins of a site give its pages, each typed with the props of its body. They
 * come from the theme of each plugin, and a site can give its own.
 */
type ThemeBodies<A extends Site<any, any>> = Named<Partial<BodyComponents<SiteBodies<A>>>>;

/**
 * The theme of a plugin, which the `theme` of the plugin names by its module. It has a component for each view and
 * body that its types `T` declare: `export default { views: { ... } } satisfies PluginTheme<BlogTypes>`. It adds
 * to the theme of the site, so it has no `Root`, `NotFound`, `ServerError` or `extends`. Its `slots` take every slot of the layouts of
 * `vuesho/layouts`, besides those of `ThemeSlots`, since the plugin doesn't know which layouts the site uses.
 */
export type PluginTheme<T extends PluginTypes = {}> = Omit<
  Theme,
  "views" | "bodies" | "slots" | "Root" | "NotFound" | "ServerError" | "extends"
> & {
  Root?: never;
  NotFound?: never;
  ServerError?: never;
  extends?: never;
  slots?: SlotComponents<Omit<BuiltInLayoutSlots, keyof ThemeSlots> & ThemeSlots>;
} & ([keyof NonNullable<T["views"]>] extends [never]
    ? { views?: Theme["views"] }
    : {
        views: {
          [K in keyof NonNullable<T["views"]>]: PageComponent<
            ViewPageOf<NonNullable<T["views"]>, K>
          >;
        };
      }) &
  ([keyof NonNullable<T["bodies"]>] extends [never]
    ? { bodies?: Theme["bodies"] }
    : { bodies: BodyComponents<NonNullable<T["bodies"]>> });

/**
 * The options of `defineTheme<typeof app>()`: a theme whose `layouts`, `views` and `bodies` are checked against the
 * pages and the plugins of the site `A`.
 */
export type ThemeOptions<A extends Site<any, any>> = [A] extends [never]
  ? Theme
  : Omit<Theme, "layouts" | "views" | "bodies"> & {
      layouts?: ThemeLayouts<A>;
      views?: ThemeViews<A>;
      bodies?: ThemeBodies<A>;
    };

export type ResolvedTheme = Omit<
  Theme,
  "extends" | "layouts" | "views" | "bodies" | "head" | "slots" | "layoutProps"
> &
  Required<Pick<Theme, "layouts" | "views" | "bodies" | "head">> & {
    /** The components of each slot, in the order of the themes. */
    slots: Record<string, Component[]>;
    layoutProps: NonNullable<Theme["layoutProps"]>[];
  };

/** The components of a slot that adds to a place or wraps a part, in the order of the themes. */
export function getSlotComponents(theme: ResolvedTheme, name: string): Component[] {
  return theme.slots[name] ?? [];
}

/** The component of a slot that replaces a part: the last theme's, the site's after the plugins', a later plugin's. */
export function resolveReplacingSlot(theme: ResolvedTheme, name: string): Component | undefined {
  return theme.slots[name]?.at(-1);
}

/**
 * The components that the themes give a slot that adds to a place, as one component that renders them in order, or
 * `undefined` when the themes give none. A layout of the site renders a slot of its own with it.
 */
export function useAddingSlot(name: ThemeSlotName<"add">): Component | undefined {
  const components = getSlotComponents(useAppState("useAddingSlot").theme, name);
  if (components.length === 0) return;

  const Slot: FunctionalComponent = () => components.map((component) => h(component));
  return Slot;
}

/**
 * The component that the themes give a slot that replaces a part: the last one, or `undefined` when the themes give
 * none. A layout of the site renders a slot of its own with it.
 */
export function useReplacingSlot(name: ThemeSlotName<"replace">): Component | undefined {
  return resolveReplacingSlot(useAppState("useReplacingSlot").theme, name);
}

/**
 * A component that renders its default slot inside the components that the themes give a slot that wraps a part, the
 * first one innermost, so the theme of the site is the outermost. Without them, it renders its default slot. A layout
 * of the site renders a slot of its own with it.
 */
export function useWrappingSlot(name: ThemeSlotName<"wrap">): Component {
  const components = getSlotComponents(useAppState("useWrappingSlot").theme, name);
  const Slot: FunctionalComponent = (_, { slots }) => {
    // Each component wraps the render of the ones before it.
    let render: () => VNodeChild = () => slots.default?.();

    for (const component of components) {
      const inner = render;
      render = () => h(component, null, { default: inner });
    }

    return render();
  };

  return Slot;
}

export function resolveTheme(
  theme: Theme,
  plugins: readonly PluginThemeEntry[] = [],
): ResolvedTheme {
  const extended = [theme.extends ?? []].flat().map((each) => resolveTheme(each));

  // The themes of the plugins, each once, since the plugins of one package can share a theme.
  const pluginThemes = new Map<Theme, PluginThemeEntry>();

  for (const entry of plugins) {
    // A plugin names its theme by a module, `theme` of the plugin, so no type sees what the module exports, and the
    // server checks it when it starts. Vite replaces `import.meta.env.SSR`, so the browser's build leaves the checks
    // out.
    const own = entry.theme;

    if (!import.meta.env.SSR) {
      if (!pluginThemes.has(own)) pluginThemes.set(own, entry);
      continue;
    }

    if (typeof own !== "object" || own === null) {
      throw new VueshoError(
        `The module "${entry.module}" of the plugin "${entry.plugin}" doesn't default-export a theme: export its theme with \`export default { ... } satisfies PluginTheme\`.`,
      );
    }

    if (pluginThemes.has(own)) continue;
    pluginThemes.set(own, entry);

    for (const key of ["Root", "NotFound", "ServerError", "extends"] as const) {
      if (own[key] !== undefined) {
        throw new VueshoError(
          `The theme "${entry.module}" of the plugin "${entry.plugin}" sets \`${key}\`: the theme of a plugin adds to the theme of the site, without \`Root\`, \`NotFound\`, \`ServerError\` or \`extends\`.`,
        );
      }
    }
  }

  // The themes of the plugins, then the site's, after those it extends.
  const ofPluginsAndSite: Theme[] = [];
  for (const entry of pluginThemes.values()) ofPluginsAndSite.push(entry.theme);
  ofPluginsAndSite.push(theme);

  const themes = [...extended, ...ofPluginsAndSite];

  // An entry set to `undefined` doesn't remove the one of an earlier theme, like the body a plugin gives its pages.
  const mergeEntries = <K extends "layouts" | "views" | "bodies">(key: K): ResolvedTheme[K] => {
    const out: Record<string, unknown> = {};

    for (const each of themes) {
      for (const [name, value] of Object.entries(each[key] ?? {})) {
        if (value !== undefined) out[name] = value;
      }
    }

    return out as ResolvedTheme[K];
  };

  const slots: ResolvedTheme["slots"] = {};

  for (const each of extended) {
    for (const [name, entries] of Object.entries(each.slots)) {
      slots[name] ??= [];
      slots[name].push(...entries);
    }
  }

  for (const each of ofPluginsAndSite) {
    for (const [name, value] of Object.entries(each.slots ?? {})) {
      if (value === undefined) continue;

      slots[name] ??= [];
      slots[name].push(...(Array.isArray(value) ? value : [value as Component]));
    }
  }

  // The `enhanceApp` of every theme, in order.
  const hooks = themes.flatMap((each) => each.enhanceApp ?? []);
  let enhanceApp: ResolvedTheme["enhanceApp"];
  if (hooks.length > 0) {
    enhanceApp = async (ctx) => {
      for (const hook of hooks) await hook(ctx);
    };
  }

  return {
    // The component of the last theme that gives one.
    Root: themes.findLast((each) => each.Root)?.Root,
    NotFound: themes.findLast((each) => each.NotFound)?.NotFound,
    ServerError: themes.findLast((each) => each.ServerError)?.ServerError,
    layouts: mergeEntries("layouts"),
    views: mergeEntries("views"),
    bodies: mergeEntries("bodies"),
    head: themes.flatMap((each) => each.head ?? []),
    // The themes of `extends` are resolved already, so theirs are lists.
    layoutProps: themes.flatMap((each) => each.layoutProps ?? []),
    enhanceApp,
    slots,
  };
}
