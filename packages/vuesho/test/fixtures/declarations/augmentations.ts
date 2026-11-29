// A file of a site that imports the types of every built entry of Vuesho, with its own `hast` and Shiki
// (`test/site/types.test.ts`). The declarations of Vuesho change only what Vuesho declares on purpose.
import type { ElementContent } from "hast";
import type { ShikiTransformer } from "shiki";
import type {} from "vuesho/client";
import type {} from "vuesho/config";
import type {} from "vuesho/content";
import type {} from "vuesho/highlight";
import type {} from "vuesho/highlight/shiki";
import type {} from "vuesho/i18n";
import type {} from "vuesho/internal";
import type {} from "vuesho/lucide-icons";
import type {} from "vuesho/markdown";
import type {} from "vuesho/og";
import type {} from "vuesho/page-tree";
import type {} from "vuesho/schema";
import type {} from "vuesho/search";
import type {} from "vuesho/search/minisearch";
import type {} from "vuesho/search/minisearch/client";
import type {} from "vuesho/search/flexsearch";
import type {} from "vuesho/search/flexsearch/client";
import type {} from "vuesho/search/zbsearch";
import type {} from "vuesho/search/zbsearch/client";
import type {} from "vuesho/server";
import type {} from "vuesho/status-badges";
import type {} from "vuesho/vite";

// @ts-expect-error the content of an element of the site's `hast` has no node of MDX
export const mdx: ElementContent["type"] = "mdxJsxFlowElement";

// The highlighter of Vuesho runs this hook of a transformer before a page highlights its code blocks.
export const prepare: ShikiTransformer["_fd_prepare"] = (code) => void code;
