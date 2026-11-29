import { h } from "vue";
import type { AppShape, Plugin } from "vuesho/config";
import { TranslationProvider } from "vuesho/ui/translate";
import type { Translations as APIDocsTranslations } from "@vuesho/api-docs";
import {
  apiDocumentsPlugin,
  createAPIDocuments,
  type APIDocuments,
  type DocumentInput,
  type SourceOptions,
} from "@vuesho/api-docs/server";
import { DirectionIcon } from "./ui/components/direction";
import type { Translations } from "./.translations";
import packs from "./.translations/packs.json";
import { loadDocument } from "./document/load";
import {
  fromSchema,
  getPageProps,
  type AsyncAPIPageProps,
  type OutputEntry,
} from "./pages/builder";
import { createAutoPreset, type SchemaToPagesOptions } from "./pages/preset-auto";
import { toMarkdown } from "./pages/to-markdown";
import { toStaticData } from "./pages/to-static-data";
import type { AsyncAPIDocumentData } from "./route";
import type { AsyncAPIObject } from "./types";

/** What the page tree shows of the operation of a page: its action, whose direction it shows. */
interface InternalAsyncAPIMeta {
  action?: "send" | "receive";
}

export interface CreateAsyncAPIOptions {
  /**
   * The documents: a record of IDs to file paths, URLs, documents or functions that give one, or a list of file paths
   * and URLs, whose IDs are the names of their files or the last segments of their URLs, without the extension. A
   * function gives them when the documents are created, and calls `onRead` with each local file it reads.
   *
   * Only these documents load, but a document can reference other files and URLs, which the server reads, so list
   * trusted documents only.
   */
  input: DocumentInput<AsyncAPIObject>;
}

export type AsyncAPISourceOptions = SchemaToPagesOptions & SourceOptions;

/** The documents of `createAsyncAPI()`. */
export type AsyncAPIServer = APIDocuments<AsyncAPIObject, AsyncAPISourceOptions>;

/**
 * Gives AsyncAPI documents and the sources of their pages, which `asyncapiPlugin()` renders. A document loads the first
 * time a source reads it.
 */
export function createAsyncAPI(options: CreateAsyncAPIOptions): AsyncAPIServer {
  return createAPIDocuments({
    name: "asyncapi",
    kind: "AsyncAPI document",
    input: options.input,
    load: loadDocument,
    entries: (id, document, options: AsyncAPISourceOptions): OutputEntry[] =>
      fromSchema(id, document, createAutoPreset(options)),
    page(entry) {
      const props = getPageProps(entry);
      // The description of an operation is the description of its page, and a page of several operations has theirs in
      // its body.
      if (entry.type !== "page") props.showDescription = false;

      const meta: InternalAsyncAPIMeta = {
        action: entry.type === "operation" ? entry.item.action : undefined,
      };
      return { props, meta };
    },
  });
}

/** Declares the body of the pages of the plugin and the keys of the texts of its UI. */
export type AsyncAPIPluginTypes = {
  bodies: { asyncapi: AsyncAPIPageProps };
  translations: keyof Translations | keyof APIDocsTranslations;
};

/**
 * Renders the pages of every source of `createAsyncAPI()`, with the direction of their messages in the page tree, and
 * serves each document to the pages that render it.
 */
export function asyncapiPlugin<C extends AppShape>(): Plugin<C, AsyncAPIPluginTypes> {
  return apiDocumentsPlugin({
    name: "asyncapi",
    theme: "@vuesho/asyncapi/theme",
    stylesheet: "@vuesho/asyncapi/css/asyncapi.css",
    translations: packs,
    badge({ action }: InternalAsyncAPIMeta) {
      if (!action) return;

      // The page tree renders apart from the app, so the icon gets the texts of the language here.
      return h(TranslationProvider, { translations: this.texts }, () =>
        h(DirectionIcon, { action, class: "ms-auto text-[0.6875rem]" }),
      );
    },
    async data(_id, document): Promise<AsyncAPIDocumentData> {
      return { document };
    },
    staticData: toStaticData,
    text: toMarkdown,
  });
}
