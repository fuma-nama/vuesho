import { h } from "vue";
import type { AppShape, Plugin } from "vuesho/config";
import type { Translations as APIDocsTranslations } from "@vuesho/api-docs";
import {
  apiDocumentsPlugin,
  createAPIDocuments,
  type APIDocuments,
  type DocumentInput,
  type SourceOptions,
} from "@vuesho/api-docs/server";
import { MethodLabel } from "./ui/components/method-label";
import type { Translations } from "./.translations";
import packs from "./.translations/packs.json";
import { loadDocument } from "./document/load";
import { oauthPageKey, oauthReturnedKey, type OpenAPIDocumentData } from "./route";
import { fromSchema, getPageProps, type OpenAPIPageProps, type OutputEntry } from "./pages/builder";
import { createAutoPreset, type SchemaToPagesOptions } from "./pages/preset-auto";
import { toMarkdown } from "./pages/to-markdown";
import { toStaticData } from "./pages/to-static-data";
import { buildProxy, type AllowedOrigins, type ProxyOptions } from "./proxy";
import type { Document } from "./types";

/** What the page tree shows of the operation of a page. */
interface InternalOpenAPIMeta {
  /** The method, in upper case. */
  method?: string;
  webhook?: boolean;
  deprecated?: boolean;
}

export interface CreateOpenAPIOptions {
  /**
   * The documents: a record of IDs to file paths, URLs, documents or functions that give one, or a list of file paths
   * and URLs, whose IDs are the names of their files or the last segments of their URLs, without the extension. A
   * function gives them when the documents are created, and calls `onRead` with each local file it reads.
   *
   * Only these documents load, but a document can reference other files and URLs, which the server reads, so list
   * trusted documents only.
   */
  input: DocumentInput<Document>;
}

export type OpenAPISourceOptions = SchemaToPagesOptions & SourceOptions;

/** The documents of `createOpenAPI()`. */
export type OpenAPIServer = APIDocuments<Document, OpenAPISourceOptions>;

/**
 * Gives OpenAPI documents and the sources of their pages, which `openapiPlugin()` renders. A document loads the first
 * time a source reads it.
 */
export function createOpenAPI(options: CreateOpenAPIOptions): OpenAPIServer {
  return createAPIDocuments({
    name: "openapi",
    kind: "OpenAPI document",
    input: options.input,
    load: loadDocument,
    entries: (id, document, options: OpenAPISourceOptions): OutputEntry[] =>
      fromSchema(id, document, createAutoPreset(options)),
    page(entry) {
      const props = getPageProps(entry);
      const meta: InternalOpenAPIMeta = {};
      if (entry.type !== "page") {
        // The description of an operation is the description of its page, and a page of several operations has theirs
        // in its body.
        props.showDescription = false;
        meta.method = entry.item.method.toUpperCase();
        meta.webhook = entry.type === "webhook";
        meta.deprecated = entry.info.deprecated;
      }

      return { props, meta };
    },
  });
}

/** Declares the body of the pages of the plugin and the keys of the texts of its UI. */
export type OpenAPIPluginTypes = {
  bodies: { openapi: OpenAPIPageProps };
  translations: keyof Translations | keyof APIDocsTranslations;
};

export interface OpenAPIPluginOptions {
  /**
   * The proxy for playground requests to APIs that don't allow requests from your site: a site route, which renders on
   * request and reaches the servers of the documents of every page, or `{ url }` for a proxy served elsewhere, like one
   * made by `createProxy()`.
   */
  proxy?:
    | true
    | (ProxyOptions & {
        /** Origins the proxy may forward requests to, or `"public"` for any non-private host. */
        allowedOrigins?: AllowedOrigins;
        /** @defaultValue "/_openapi/proxy" */
        path?: string;
      })
    | { url: string };
  /**
   * A page that OAuth flows redirect to, `<path>.html` with its script at `<path>.js`, which sends readers back to the
   * page that started the flow. Without it, a flow returns to its own page.
   */
  oauth?: true | { /** @defaultValue "/_openapi/oauth" */ path?: string };
  /**
   * Shows each operation's method in the page tree, a badge on webhooks, and a line through deprecated ones.
   *
   * @defaultValue true
   */
  badges?: boolean;
}

// Only this origin can set the page, since `sessionStorage` isn't shared with subdomains. The answer of the provider
// goes through it too, because scripts on the page can read its address.
const oauthScript = `const page = sessionStorage.getItem('${oauthPageKey}');
if (page) {
  sessionStorage.setItem('${oauthReturnedKey}', location.href);
  location.replace(location.origin + page);
}`;

/**
 * Renders the pages of every source of `createOpenAPI()`, and serves each document to the pages that render it.
 */
export function openapiPlugin<C extends AppShape>({
  proxy,
  oauth,
  badges = true,
}: OpenAPIPluginOptions = {}): Plugin<C, OpenAPIPluginTypes> {
  // The proxy of the site, at a path of its server, or one elsewhere at `url`.
  let proxyOptions: ProxyOptions & { allowedOrigins?: AllowedOrigins } = {};
  let proxyPath: string | undefined;
  let proxyUrl: string | undefined;
  if (proxy === true) proxyPath = "/_openapi/proxy";
  else if (proxy && "url" in proxy) proxyUrl = proxy.url;
  else if (proxy) {
    proxyOptions = proxy;
    proxyPath = proxy.path ?? "/_openapi/proxy";
  }

  let oauthPath: string | undefined;
  if (oauth) oauthPath = (oauth === true ? undefined : oauth.path) ?? "/_openapi/oauth";

  return apiDocumentsPlugin({
    name: "openapi",
    theme: "@vuesho/openapi/theme",
    stylesheet: "@vuesho/openapi/css/openapi.css",
    translations: packs,
    badge: badges
      ? (meta: InternalOpenAPIMeta) => {
          if (meta.webhook) {
            const badgeClass =
              "ms-auto border border-current px-1 rounded-lg text-xs text-nowrap font-mono";
            return h("span", { class: badgeClass }, "Webhook");
          }

          if (meta.method)
            return h(MethodLabel, { method: meta.method, class: "ms-auto text-xs text-nowrap" });
        }
      : undefined,
    async data(_id, document): Promise<OpenAPIDocumentData> {
      return {
        document,
        proxyUrl: proxyPath ? this.addBasePath(proxyPath) : proxyUrl,
        oauthRedirectUrl: oauthPath && this.addBasePath(`${oauthPath}.html`),
      };
    },
    staticData: toStaticData,
    text: toMarkdown,
    routes({ createApi }, documents) {
      if (proxyPath) {
        const { handle } = buildProxy({
          ...proxyOptions,
          // The documents as the content of the request reads them, which a dynamic source reads again.
          documents: async () => documents(),
        });
        createApi({ path: proxyPath, render: "dynamic", ALL: handle });
      }

      if (oauthPath) {
        // The script is a file, so the page works under a Content Security Policy that blocks inline scripts. The
        // meta tag keeps the authorization code in the URL out of referrers on static hosts, which send no header.
        const page = `<meta name="referrer" content="no-referrer"><script src="${this.addBasePath(`${oauthPath}.js`)}"></script>`;

        createApi({
          path: `${oauthPath}.html`,
          render: "static",
          GET: () =>
            new Response(page, {
              headers: { "Content-Type": "text/html", "Referrer-Policy": "no-referrer" },
            }),
        });
        createApi({
          path: `${oauthPath}.js`,
          render: "static",
          GET: () => new Response(oauthScript, { headers: { "Content-Type": "text/javascript" } }),
        });
      }
    },
  });
}
