import type { ApiRoute, AppShape, Plugin } from "vuesho/config";
import { blockId } from "vuesho/markdown";
import {
  parseBlockFeedback,
  parsePageFeedback,
  type ActionResponse,
  type BlockFeedback,
  type PageFeedback,
} from "./ui/components/feedback/schema";
import type { Translations } from "./.translations";
import packs from "./.translations/packs.json";

/** The page data that `feedbackPlugin()` adds to a content page. */
export interface FeedbackPageData {
  /** The URLs the feedback forms of a content page send to: the routes of `feedbackPlugin()`. */
  feedback?: { page?: string; text?: string };
}

const pageFeedbackPath = "/api/feedback/page";
const textFeedbackPath = "/api/feedback/text";

export interface FeedbackPluginOptions {
  /** Handles page feedback on the server, at `/api/feedback/page`. A thrown `Response` becomes the answer. */
  onPageFeedbackAction?: (feedback: PageFeedback) => Promise<ActionResponse>;
  /** Handles feedback on selected text, like `onPageFeedbackAction`, at `/api/feedback/text`. */
  onTextFeedbackAction?: (feedback: BlockFeedback) => Promise<ActionResponse>;
}

/** The API route of a form: it parses the feedback, and answers with what the action of the site returns. */
function createFeedbackRoute<T>(
  path: string,
  parse: (value: unknown) => T | undefined,
  action: (feedback: T) => Promise<ActionResponse>,
): ApiRoute {
  return {
    path,
    async POST(request) {
      const feedback = parse(await request.json().catch(() => undefined));
      if (feedback === undefined) return new Response("invalid body type", { status: 400 });

      try {
        return Response.json(await action(feedback));
      } catch (error) {
        if (error instanceof Response) return error;
        throw error;
      }
    },
  };
}

/**
 * Declares the keys of the texts of the forms, which `ui.translations` of the site translates, and the page data that
 * tells the forms where to send.
 */
export type FeedbackPluginTypes = { translations: keyof Translations; pageData: FeedbackPageData };

/**
 * Adds feedback forms for content pages and for the text a reader selects. Each action given adds its route, the
 * texts of the forms join those of the site, and text feedback gives each block of the pages its id.
 */
export function feedbackPlugin<C extends AppShape>(
  options: FeedbackPluginOptions = {},
): Plugin<C, FeedbackPluginTypes> {
  const { onPageFeedbackAction, onTextFeedbackAction } = options;

  return {
    name: "feedback",
    theme: onTextFeedbackAction ? "@vuesho/feedback/theme/text" : "@vuesho/feedback/theme",
    stylesheet: "@vuesho/feedback/css/feedback.css",
    translations: packs,
    // The popup of text feedback opens in a block with an id and `data-block="feedback"`.
    markdown: onTextFeedbackAction
      ? () => ({ markdownItPlugins: [[blockId, { addDataAttribute: "feedback" }]] })
      : undefined,
    routes({ createApi }) {
      if (onPageFeedbackAction) {
        createApi(createFeedbackRoute(pageFeedbackPath, parsePageFeedback, onPageFeedbackAction));
      }
      if (onTextFeedbackAction) {
        createApi(createFeedbackRoute(textFeedbackPath, parseBlockFeedback, onTextFeedbackAction));
      }
    },
    transformPage(_data, { page }) {
      if (!page || !(onPageFeedbackAction || onTextFeedbackAction)) return;

      return {
        feedback: {
          page: onPageFeedbackAction ? this.addBasePath(pageFeedbackPath) : undefined,
          text: onTextFeedbackAction ? this.addBasePath(textFeedbackPath) : undefined,
        },
      };
    },
  };
}
