// A local fake of the Sanity client, which answers the queries the source makes with the documents of a type.
import type { LiveEvent, SanityClient } from "@sanity/client";

const span = (text: string, marks: string[] = []) => ({
  _type: "span",
  _key: `s-${text.length}-${marks.join("")}`,
  text,
  marks,
});

const block = (key: string, children: unknown[], extra: Record<string, unknown> = {}) => ({
  _type: "block",
  _key: key,
  style: "normal",
  markDefs: [],
  children,
  ...extra,
});

export function guideBody() {
  return [
    block("h-overview", [span("Overview")], { style: "h2" }),
    block(
      "p-intro",
      [
        span("Read "),
        span("the install guide", ["ref1"]),
        span(", "),
        span("a draft", ["ref2"]),
        span(", "),
        span("Vue", ["strong", "link1"]),
        span(" and "),
        span("code", ["code"]),
        span("."),
      ],
      {
        markDefs: [
          {
            _key: "ref1",
            _type: "internalLink",
            reference: { _type: "reference", _ref: "doc-install" },
          },
          {
            _key: "ref2",
            _type: "internalLink",
            reference: { _type: "reference", _ref: "doc-draft" },
          },
          { _key: "link1", _type: "link", href: "https://vuejs.org" },
        ],
      },
    ),
    block("li-1", [span("First")], { listItem: "bullet", level: 1 }),
    block("li-2", [span("Second")], { listItem: "bullet", level: 1 }),
    block("h-details", [span("Details")], { style: "h3" }),
    { _type: "code", _key: "code-1", language: "ts", code: "const answer: number = 42;" },
    {
      _type: "callout",
      _key: "callout-1",
      type: "warning",
      title: [block("c-title", [span("Careful")])],
      body: [block("c-body", [span("It is hot.")])],
    },
    {
      _type: "image",
      _key: "image-1",
      alt: "A diagram",
      asset: { _type: "reference", _ref: "image-Tb9Ew8CXIwaY6R1kjMvI0uRR-800x600-png" },
    },
    {
      _type: "tabs",
      _key: "tabs-1",
      items: [
        { _type: "tab", _key: "npm", title: "npm", body: [block("t-npm", [span("npm i vuesho")])] },
        {
          _type: "tab",
          _key: "pnpm",
          title: "pnpm",
          body: [block("t-pnpm", [span("pnpm add vuesho")])],
        },
      ],
    },
    {
      _type: "cards",
      _key: "cards-1",
      items: [
        { _type: "card", _key: "card-1", url: "/install", title: [block("k", [span("Install")])] },
      ],
    },
    {
      _type: "steps",
      _key: "steps-1",
      items: [{ _type: "step", _key: "step-1", body: [block("st", [span("Install it")])] }],
    },
    {
      _type: "files",
      _key: "files-1",
      items: [
        {
          _type: "folder",
          _key: "f-src",
          name: "src",
          defaultOpen: true,
          items: [{ _type: "file", _key: "f-theme", name: "theme.ts" }],
        },
      ],
    },
  ];
}

export interface FakeSanity {
  client: SanityClient;
  docs: Record<string, unknown>[];
  /**
   * Sanity's drafts, by the `_id` of their document, which the `drafts` perspective shows over `docs`, as the Sanity API
   * gives them the `_id` of the published document.
   */
  drafts: Record<string, unknown>[];
  /** The secret that the Presentation tool stored in the dataset, which a query with a token reads. */
  secret: string;
  /** The config of each query, which `withConfig()` changes, with the `cacheMode` and the `lastLiveEventId` it passes. */
  queries: {
    perspective?: unknown;
    token?: string;
    useCdn?: boolean;
    list: boolean;
    cacheMode?: string;
    lastLiveEventId?: string;
  }[];
  calls: { list: number; doc: number };
  /** The listeners of the Live Content API, with the token and the options each listens with. */
  listeners: {
    token?: string;
    includeDrafts?: boolean;
    next: (event: LiveEvent) => void;
    closed: boolean;
  }[];
}

interface FakeConfig {
  perspective?: unknown;
  token?: string;
  useCdn?: boolean;
}

/**
 * Answers the list of the documents and each document from `docs`, which a test can change, for the documents of
 * `dataset`, whose sync tags start with its name, or with `s1` for `production`.
 */
export function fakeSanity({ dataset = "production" }: { dataset?: string } = {}): FakeSanity {
  const tag = dataset === "production" ? "s1" : dataset;
  const fake: FakeSanity = {
    docs: [
      {
        _id: "doc-guide",
        _type: "docs",
        _createdAt: "2026-07-01T00:00:00Z",
        _updatedAt: "2026-07-02T00:00:00Z",
        title: "Guide",
        description: "Start here",
        slug: { _type: "slug", current: "guide" },
        body: guideBody(),
      },
      {
        _id: "doc-install",
        _type: "docs",
        _updatedAt: "2026-07-02T00:00:00Z",
        title: "Install",
        slug: { _type: "slug", current: "install" },
        body: [block("b", [span("Install it.")])],
      },
    ],
    drafts: [],
    secret: "studio-secret",
    queries: [],
    calls: { list: 0, doc: 0 },
    listeners: [],
    client: undefined!,
  };
  const clientOf = (config: FakeConfig): SanityClient =>
    ({
      config: () => ({ projectId: "abc123", dataset, ...config }),
      withConfig: (next: FakeConfig) => clientOf({ ...config, ...next }),
      getUrl: (uri: string) => `https://abc123.api.sanity.io/v2025-02-19${uri}`,
      getDataUrl: (operation: string) => `/data/${operation}/${dataset}`,
      // An observable of the events of the Live Content API, which a test sends with `listeners`.
      live: {
        events: ({ includeDrafts }: { includeDrafts?: boolean } = {}) => ({
          subscribe({ next }: { next: (event: LiveEvent) => void }) {
            const listener = { token: config.token, includeDrafts, next, closed: false };
            fake.listeners.push(listener);
            return { unsubscribe: () => void (listener.closed = true) };
          },
        }),
      },
      async fetch(
        query: string,
        params: { docType?: string; id?: string; secret?: string },
        options: { filterResponse?: boolean; cacheMode?: string; lastLiveEventId?: string } = {},
      ) {
        // The query of `validatePreviewUrl()`, which reads the secrets of the Presentation tool.
        if (query.includes("sanity.previewUrlSecret")) {
          const found = config.token !== undefined && params.secret === fake.secret;
          return {
            private: found
              ? { _id: "secret-1", _updatedAt: "2026-11-21T00:00:00Z", secret: fake.secret }
              : null,
            public: null,
          };
        }
        const { perspective } = config;
        const drafts =
          config.token !== undefined && [perspective].flat().includes("drafts") ? fake.drafts : [];
        const docs = [
          ...fake.docs.map((doc) => drafts.find((draft) => draft._id === doc._id) ?? doc),
          ...drafts.filter((draft) => !fake.docs.some((doc) => doc._id === draft._id)),
        ].filter((doc) => doc._type === params.docType);
        const { token, useCdn } = config;
        const { cacheMode, lastLiveEventId } = options;
        fake.queries.push({
          perspective,
          token,
          useCdn,
          list: params.id === undefined,
          ...(cacheMode && { cacheMode }),
          ...(lastLiveEventId && { lastLiveEventId }),
        });
        let result: unknown;
        if (params.id !== undefined) {
          fake.calls.doc++;
          result = structuredClone(docs.find((doc) => doc._id === params.id) ?? null);
        } else {
          fake.calls.list++;
          result = docs.map((doc) => structuredClone({ ...doc, body: undefined }));
        }
        // The Query API gives a sync tag for each document a query reads, and one for the type it filters by.
        const syncTags = [
          `${tag}:${params.docType}`,
          ...docs.map((doc) => `${tag}:${String(doc._id)}`),
        ];
        return options.filterResponse === false ? { result, syncTags, ms: 1, query } : result;
      },
    }) as unknown as SanityClient;
  fake.client = clientOf({});
  return fake;
}
