/**
 * The parts of API docs integrations that run in the app and on the server.
 *
 * @module
 */
// The UI is a port of `shared-api` of Fumadocs, with the Vue parts of `@fumadocs/json-schema`.
import {
  defineComponent,
  h,
  toRef,
  type ComponentObjectPropsOptions,
  type ComponentPropsOptions,
  type DefineComponent,
  type PropType,
  type Ref,
  type VNodeChild,
} from "vue";
import { useDataRoute } from "vuesho/client";
import { getDocumentDataPath } from "./data-route";

export type { Translations } from "./.translations";

// The types of the code usages of an integration. Each integration's registry is the one of its Fumadocs package.
export interface CodeUsageGeneratorRegistry<Data = unknown, Context = unknown> {
  add: (id: string, generator: CodeUsageGenerator<Data, Context>) => void;
  get: (id: string) => CodeUsageGenerator<Data, Context> | undefined;
  addInline: (generator: InlineCodeUsageGenerator<Data, Context>) => void;
  /**
   * @returns whether a generator was removed
   */
  remove: (id: string) => boolean;
  map: () => Map<string, CodeUsageGenerator<Data, Context>>;
}

/**
 * Generates the code example of a programming language.
 */
export interface CodeUsageGenerator<Data = unknown, Context = unknown> {
  generate: (data: Data, context: Context) => string;
  lang: string;
  label?: string;
}

/**
 * Generates the code example of a programming language, given inline.
 */
export interface InlineCodeUsageGenerator<Data = unknown, Context = unknown> {
  id?: string;
  lang: string;
  label?: string;
  /**
   * The code, a function that gives it, or `false` to disable the generator.
   */
  source?: string | CodeUsageGeneratorFn<Data, Context> | false;
}

type CodeUsageGeneratorFn<Data, Context> = (data: Data, context: Context) => string;

/**
 * Defines the page component of an integration, like `<OpenAPIPage>`, which reads its document from the data route of
 * the plugin `name`, under `source`, the key of the source of its page, which the plugin gives with the props of the page.
 */
export function defineDocumentPage<Props extends { source?: string }, Data extends object>({
  name,
  label,
  prop = "document",
  props,
  setup,
}: {
  /** The name of the plugin, like `openapi`. */
  name: string;
  /** The name of the integration, like `OpenAPI`, which names the component `<OpenAPIPage>`. */
  label: string;
  /** The prop of the ID of the document. */
  prop?: string;
  props: ComponentObjectPropsOptions<Props>;
  /**
   * Sets the page up once the data of its document has loaded, with that data, like a context the page provides. It
   * gives the render function of the page.
   */
  setup: (props: Props, data: Readonly<Ref<Data>>) => () => VNodeChild;
}): DefineComponent<Props> {
  // The page renders it once the data has loaded, so `setup` reads the data as soon as it runs.
  const Loaded = defineComponent({
    name: `${label}Document`,
    props: {
      page: { type: Object as PropType<Props>, required: true },
      data: { type: Object as PropType<Data>, required: true },
    },
    setup(loaded) {
      return setup(loaded.page, toRef(loaded, "data"));
    },
  });

  return defineComponent({
    name: `${label}Page`,
    props: { ...props, source: String } as ComponentPropsOptions,
    setup(raw) {
      const props = raw as Props;
      // The pages of a document in a source share one fetch of it.
      const id = () => (props as Record<string, string>)[prop]!;
      const path = () => getDocumentDataPath(name, props.source, id());
      const data = useDataRoute<Data>(path);

      // A page of the sources preloads its document, which the plugin serves, and the browser renders it once loaded.
      // The server renders once the data has loaded, so there a missing value is a document that no source serves.
      return () => {
        if (data.value) return h(Loaded, { page: props, data: data.value });
        if (import.meta.env.SSR) {
          throw new Error(
            `\`<${label}Page>\` reads the document "${id()}" from "${path()}", which no source serves: on a site of several sources, pass \`source\`, the key of the source whose pages have the document.`,
          );
        }
        return null;
      };
    },
  }) as unknown as DefineComponent<Props>;
}

/** The title of an ID, like `Get User` of `getUser`. */
export function idToTitle(id: string): string {
  const title = id
    // Only the part after the last `.` counts, so `migrations.dev` gives `dev`.
    .slice(id.lastIndexOf(".") + 1)
    .replaceAll("-", " ")
    // A word starts at a capital after a lowercase letter or a digit, unless the capital ends the ID: `getUser` and
    // `userAPI`, but `KSeF`.
    .replace(/([a-z0-9])(?=[A-Z][A-Za-z0-9])/g, "$1 ")
    // And at the last capital of an acronym, like `HTTPServer`.
    .replace(/([A-Z]{2,})([A-Z][a-z])/g, "$1 $2");

  return title.charAt(0).toLocaleUpperCase() + title.slice(1);
}

/** A URL and a path joined with one `/`. */
export function joinURL(base: string, pathname: string): string {
  if (pathname.startsWith("/")) pathname = pathname.slice(1);
  if (base.endsWith("/")) base = base.slice(0, -1);

  return pathname.length > 0 ? `${base}/${pathname}` : base;
}

/** The URL of a server, with the values of its variables, like `{region}`. */
export function resolveServerUrl(template: string, variables: Record<string, string>): string {
  for (const [key, value] of Object.entries(variables)) {
    template = template.replaceAll(`{${key}}`, value);
  }

  return template;
}
