// Copied from `packages/openapi/src/requests/media/adapter.ts`, `packages/openapi/src/requests/string-utils.ts` and
// `packages/shared-api/src/codegen.ts` of Fumadocs at `fumadocs-openapi@12.6.12`, since no entry of the package exports
// `defaultAdapters`.
// @ts-expect-error -- `xml-js` has no types for this module
import js2xml from "xml-js/lib/js2xml";

interface BaseContext {
  /**
   * Data that your own example generator passes to your own media adapter.
   */
  customData?: Record<string, unknown>;
}

interface GoContext extends BaseContext {
  lang: "go";
  addImport: (name: string) => void;
}

interface JavaScriptContext extends BaseContext {
  lang: "js";
  addImport: (pkg: string, name: string) => void;
}

interface JavaContext extends BaseContext {
  lang: "java";
  addImport: (specifier: string) => void;
}

interface CSharpContext extends BaseContext {
  lang: "csharp";
  addImport: (specifier: string) => void;
  /** The declared media type, like `application/merge-patch+json`. */
  bodyMediaType: string;
}

export type MediaContext =
  | JavaContext
  | GoContext
  | JavaScriptContext
  | CSharpContext
  | (BaseContext & { lang: string });

export interface MediaAdapter {
  /**
   * Encodes `data.body` in the media type, for `fetch()`.
   */
  encode: (data: { body: unknown }) => BodyInit;

  /**
   * Generates the code that creates the body in a programming language.
   *
   * @param data - the request data
   * @param ctx - the context that the generator of the language passes, with the name of the language
   *
   * @returns code that sets a `body` variable, or `undefined` when the language isn't supported, which leaves the body
   * out of the example of that language
   */
  generateExample: (data: { body: unknown }, ctx: MediaContext) => string | undefined;
}

export const defaultAdapters = {
  "application/json": {
    encode(data) {
      return JSON.stringify(data.body);
    },
    generateExample(data, ctx) {
      return str(data.body, "application/json", ctx);
    },
  },
  "application/xml": {
    encode(data) {
      return js2xml(data.body as Record<string, unknown>, {
        compact: true,
        spaces: 2,
      });
    },
    generateExample(data, ctx) {
      return str(data.body, "application/xml", ctx);
    },
  },
  "application/x-ndjson": {
    encode(data) {
      return inputToString(data.body, "application/x-ndjson");
    },
    generateExample(data, ctx) {
      return str(data.body, "application/x-ndjson", ctx);
    },
  },
  "text/plain": {
    encode(data) {
      return inputToString(data.body, "text/plain");
    },
    generateExample(data, ctx) {
      return str(data.body, "text/plain", ctx);
    },
  },
  "application/x-www-form-urlencoded": {
    encode(data) {
      return toSearchParams(data.body);
    },
    generateExample(data, ctx) {
      return str(data.body, "application/x-www-form-urlencoded", ctx);
    },
  },
  "multipart/form-data": {
    encode(data) {
      const formData = new FormData();
      const body = data.body as Record<string, unknown>;

      if (typeof body !== "object" || !body) {
        throw new Error(`Unsupported body type: ${typeof body}, expected: object`);
      }

      for (const key in body) {
        const prop = body[key];

        if (prop === null || prop === undefined || Number.isNaN(prop)) continue;

        if (Array.isArray(prop)) {
          for (const item of prop) {
            if (item === null || item === undefined) continue;
            if (item instanceof File) {
              formData.append(key, item, item.name);
            } else if (item instanceof Blob) {
              formData.append(key, item, "blob");
            } else if (typeof item === "object") {
              formData.append(key, JSON.stringify(item));
            } else {
              formData.append(key, String(item));
            }
          }
        } else if (prop instanceof File) {
          formData.set(key, prop, prop.name);
        } else if (prop instanceof Blob) {
          formData.set(key, prop, "blob");
        } else if (typeof prop === "object") {
          formData.set(key, JSON.stringify(prop));
        } else {
          formData.set(key, String(prop));
        }
      }

      return formData;
    },
    generateExample(data, ctx) {
      const s: string[] = [];
      const fields = formFields(data.body).map(([key, value]) => [JSON.stringify(key), value]);

      switch (ctx.lang) {
        case "js":
          s.push("const body = new FormData();");
          for (const [key, value] of fields) {
            s.push(`body.append(${key}, ${JSON.stringify(value)})`);
          }
          break;
        case "python":
          s.push("body = [");
          for (const [key, value] of fields) {
            s.push(`  (${key}, (None, ${JSON.stringify(value)})),`);
          }
          s.push("]");
          break;
        case "go": {
          const { addImport } = ctx as GoContext;
          addImport("bytes");
          addImport("mime/multipart");
          s.push("body := new(bytes.Buffer)", "mp := multipart.NewWriter(body)");
          for (const [key, value] of fields) {
            s.push(`mp.WriteField(${key}, ${JSON.stringify(value)})`);
          }
          s.push("mp.Close()");
          break;
        }
        case "csharp":
          s.push("var body = new MultipartFormDataContent();");
          for (const [key, value] of fields) {
            s.push(`body.Add(new StringContent(${JSON.stringify(value)}), ${key});`);
          }
          break;
        case "rust":
          s.push("let body = reqwest::multipart::Form::new()");
          for (const [key, value] of fields) s.push(`  .text(${key}, ${JSON.stringify(value)})`);
          s[s.length - 1] += ";";
          break;
      }

      if (s.length > 0) return s.join("\n");
    },
  },
  "application/octet-stream": {
    encode(data) {
      return data.body as BodyInit;
    },
    generateExample() {
      return undefined;
    },
  },
} satisfies Record<string, MediaAdapter>;

function str(
  init: unknown,
  mediaType:
    | "application/x-www-form-urlencoded"
    | "application/x-ndjson"
    | "application/json"
    | "application/xml"
    | "text/plain",
  ctx: MediaContext,
) {
  if (ctx.lang === "js" && mediaType === "application/json") {
    return `const body = JSON.stringify(${JSON.stringify(init, null, 2)})`;
  }

  const text = inputToString(init, mediaType);
  switch (ctx.lang) {
    case "js":
      return `const body = ${jsTemplateLiteral(text)}`;
    case "python":
      return `body = ${pythonString(text)}`;
    case "go":
      (ctx as GoContext).addImport("strings");
      return `body := strings.NewReader(${goString(text)})`;
    case "java":
      (ctx as JavaContext).addImport("java.net.http.HttpRequest.BodyPublishers");
      return `var body = BodyPublishers.ofString(${javaTextBlock(text)});`;
    case "csharp": {
      // `StringContent` refuses the parameters of a media type, and `Encoding.UTF8` writes the charset.
      const [type] = (ctx as CSharpContext).bodyMediaType.split(";", 1);
      return `var body = new StringContent(${csharpRawString(text)}, Encoding.UTF8, "${type!.trim()}");`;
    }
    case "rust":
      return `let body = ${rustString(text)};`;
    case "ruby":
      return `body = ${rubyString(text)}`;
  }
}

function inputToString(value: unknown, format = "application/json"): string {
  if (typeof value === "string" && format !== "application/json") return value;

  if (format === "application/x-ndjson") {
    return Array.isArray(value)
      ? value.map((v) => JSON.stringify(v)).join("\n")
      : JSON.stringify(value);
  }

  if (format === "application/x-www-form-urlencoded") return toSearchParams(value).toString();

  if (format === "application/xml") return js2xml(value, { compact: true, spaces: 2 });

  return JSON.stringify(value, null, 2);
}

function formFields(value: unknown): [key: string, value: string][] {
  if (typeof value !== "object" || !value) {
    throw new Error(`A form body must be an object, but received: ${typeof value}`);
  }

  const fields: [key: string, value: string][] = [];
  for (const [key, field] of Object.entries(value)) {
    for (const item of Array.isArray(field) ? field : [field]) {
      if (item == null || Number.isNaN(item)) continue;
      fields.push([key, typeof item === "object" ? JSON.stringify(item) : String(item)]);
    }
  }
  return fields;
}

function toSearchParams(value: unknown): URLSearchParams {
  return new URLSearchParams(formFields(value));
}

function backslash(c: string): string {
  if (c === "\r") return "\\r";
  if (c === "\0") return "\\000";
  return `\\${c}`;
}

function escapeTripleQuotes(str: string): string {
  return str.replace(/[\\\r\0]|"(?=""|$)/g, backslash);
}

function pythonString(str: string): string {
  return `"""${escapeTripleQuotes(str)}"""`;
}

function javaTextBlock(str: string): string {
  // oxlint-disable-next-line no-control-regex -- Java also strips U+001C to U+001F
  const content = escapeTripleQuotes(str).replace(/(?:[^\S\n]|[\x1c-\x1f])(?=\n)/g, (c) =>
    c === " " ? "\\s" : `${c}\\n\\`,
  );
  // A closing delimiter on its own line keeps the indent, and the `\` joins the trailing white space to it.
  // oxlint-disable-next-line no-control-regex
  return !str.endsWith("\n") && /^[\s\x1c-\x1f]|[\s\x1c-\x1f]$/.test(str)
    ? `"""\n${content}\\\n"""`
    : `"""\n${content}"""`;
}

function jsTemplateLiteral(str: string): string {
  return `\`${str.replace(/[\\`\r]|\$\{/g, backslash)}\``;
}

const goEscapes: Record<string, string> = {
  "`": '"`"',
  "\r": '"\\r"',
  "\0": '"\\x00"',
  "\uFEFF": '"\\uFEFF"',
};

function goString(str: string): string {
  return `\`${str.replace(/[`\r\0\uFEFF]/g, (c) => `\` + ${goEscapes[c]} + \``)}\``;
}

const rustEscapes: Record<string, string> = { "\\": "\\\\", '"': '\\"', "\r": "\\r", "\t": "\\t" };

function rustEscapedString(str: string): string {
  const escaped = str.replace(
    /[\\"\r\t\u202a-\u202e\u2066-\u2069]/g,
    (c) => rustEscapes[c] ?? `\\u{${c.charCodeAt(0).toString(16)}}`,
  );
  return `"${escaped}"`;
}

function rustString(str: string): string {
  if (/[\r\u202a-\u202e\u2066-\u2069]/.test(str)) return rustEscapedString(str);

  let hashes = "#";
  while (str.includes(`"${hashes}`)) hashes += "#";
  return `r${hashes}"${str}"${hashes}`;
}

function csharpRawString(str: string): string {
  let quotes = '"""';
  while (str.includes(quotes)) quotes += '"';
  return `${quotes}\n${str}\n${quotes}`;
}

const rubyEscapes: Record<string, string> = {
  "\\": "\\\\",
  '"': '\\"',
  "#": "\\#",
  "\n": "\\n",
  "\r": "\\r",
  "\t": "\\t",
  "\0": "\\u{0}",
};

function rubyString(str: string): string {
  if (/[\r\0]/.test(str)) return `"${str.replace(/[\\"#\n\r\t\0]/g, (c) => rubyEscapes[c]!)}"`;
  return `'${str.replace(/[\\']/g, "\\$&")}'`;
}
