// Ported from `packages/openapi/src/playground/auth.tsx` of Fumadocs.

import { h, type Component, type FunctionalComponent } from "vue";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import type { FieldKey } from "@vuesho/stf";
import type { OpenAPIRuntime } from "../client/create-page";
import type { RawRequestData } from "../requests";
import type { OperationObject, SecuritySchemeObject } from "../types";

export interface AuthRequirement {
  /** The ID of the security scheme. */
  id: string;
  scopes: string[];
  scheme: SecuritySchemeObject;
}

/**
 * How the playground handles a security scheme: its rows, and how its value authorizes requests. An option left out
 * comes from the next provider of the scheme, and then from the built-in one.
 */
export interface AuthProvider {
  /** The ID of the security schemes it handles, or a function. Without it, the provider handles every scheme. */
  on?: string | ((item: AuthRequirement) => boolean);
  /** The component of the rows of the field. */
  render?: Component<AuthRenderProps>;
  /** Writes the value into the request data, for sending and for code usages. */
  onRequest?: (data: RawRequestData, value: unknown, field: AuthField) => void;
}

export interface AuthRenderProps {
  field: AuthField;
  /**
   * A row that edits the value, or its property at `path`. `start` is also a slot of the same name, and the slot `end`
   * goes after the input, like a button that fills the value.
   */
  Value: Component<{
    name: string;
    type?: string;
    description?: string;
    /** A secret string by default, entered in a password input. */
    schema?: Exclude<JsonSchema, boolean>;
    path?: string;
    /** A fixed text before the input, like the scheme of a token. */
    start?: string;
  }>;
  /** A row that opens `component` in a panel. `title` is also a slot of the same name. */
  Panel: Component<{ title?: string; component: Component<AuthPanelProps> }>;
}

export interface AuthPanelProps {
  field: AuthField;
  /** Goes back to the request. */
  close: () => void;
}

export interface AuthField {
  schemeId: string;
  scheme: SecuritySchemeObject;
  scopes: string[];
  /** The field that holds its value, in the auth values of the page. */
  fieldName: FieldKey;
  /** The `sessionStorage` key of its value, which is kept while the tab is open. */
  storageKey: string;
  defaultValue: unknown;
  provider: AuthProvider;
}

const BasicRows: FunctionalComponent<AuthRenderProps> = ({ field, Value }) => [
  h(Value, {
    name: "username",
    type: "basic",
    description: field.scheme.description,
    path: "username",
    schema: { type: "string" },
  }),
  h(Value, { name: "password", path: "password" }),
];

const ApiKeyRow: FunctionalComponent<AuthRenderProps> = ({ field: { scheme }, Value }) =>
  scheme.type === "apiKey"
    ? h(Value, { name: scheme.name!, type: scheme.in, description: scheme.description })
    : null;

const BearerRow: FunctionalComponent<AuthRenderProps> = ({ field: { scheme }, Value }) =>
  h(Value, {
    name: "Authorization",
    type: "header",
    start: getAuthScheme(scheme),
    description: scheme.description,
  });

const builtinProviders: AuthProvider[] = [
  {
    on: ({ scheme }) => scheme.type === "http" && scheme.scheme?.toLowerCase() === "basic",
    render: BasicRows,
    onRequest(data, value) {
      const { username, password } = value as Record<string, string>;
      data.header.Authorization = `Basic ${btoa(`${username}:${password}`)}`;
    },
  },
  {
    on: ({ scheme }) => scheme.type === "apiKey",
    render: ApiKeyRow,
    onRequest(data, value, { scheme }) {
      if (scheme.type === "apiKey") data[scheme.in as "header"][scheme.name!] = value;
    },
  },
  {
    on: ({ scheme }) => scheme.type === "mutualTLS",
    render: () => null,
    onRequest() {},
  },
  {
    render: BearerRow,
    onRequest(data, value, { scheme }) {
      const token = value as string;
      data.header.Authorization = token.includes(" ") ? token : `${getAuthScheme(scheme)} ${token}`;
    },
  },
];

function findProvider(providers: AuthProvider[] = [], item: AuthRequirement): AuthProvider {
  const match = ({ on }: AuthProvider) => {
    if (on === undefined) return true;
    return typeof on === "string" ? on === item.id : on(item);
  };
  let provider = builtinProviders.find(match)!;

  for (let i = providers.length - 1; i >= 0; i--) {
    if (match(providers[i])) provider = { ...provider, ...providers[i] };
  }
  return provider;
}

function getDefaultValue(scheme: SecuritySchemeObject): unknown {
  if (scheme.type === "mutualTLS") return null;
  if (scheme.type === "http" && scheme.scheme?.toLowerCase() === "basic") {
    return { username: "", password: "" };
  }
  return "";
}

function getAuthScheme(scheme: SecuritySchemeObject): string {
  if (scheme.type !== "http" || !scheme.scheme) return "Bearer";
  return `${scheme.scheme[0].toUpperCase()}${scheme.scheme.slice(1)}`;
}

export interface AuthFieldsOptions {
  /** The operation to authorize. Defaults to the security of the document. */
  operation?: OperationObject;

  /** Providers that handle security schemes, before the built-in providers. */
  providers?: AuthProvider[];

  /** Changes the generated fields, like their default values. */
  transform?: (fields: AuthField[]) => AuthField[];
}

export function getRequirements(
  { dereferenced, resolve }: OpenAPIRuntime["doc"],
  operation?: OperationObject,
): AuthRequirement[][] {
  const schemes = dereferenced.components?.securitySchemes ?? {};
  const out: AuthRequirement[][] = [];

  for (const map of operation?.security ?? dereferenced.security ?? []) {
    const list: AuthRequirement[] = [];

    for (const [id, scopes] of Object.entries(map)) {
      const scheme = resolve(schemes[id]);
      if (scheme) list.push({ id, scopes, scheme });
    }

    if (list.length > 0) out.push(list);
  }

  return out;
}

export function createAuthFields(
  requirement: AuthRequirement[] | undefined,
  storageKeyPrefix: string,
  { providers, transform }: AuthFieldsOptions,
): AuthField[] {
  if (!requirement) return [];

  const out = requirement.map((item): AuthField => ({
    schemeId: item.id,
    scheme: item.scheme,
    scopes: item.scopes,
    fieldName: ["auth", item.id],
    storageKey: `${storageKeyPrefix}auth-${item.id}`,
    defaultValue: getDefaultValue(item.scheme),
    provider: findProvider(providers, item),
  }));

  return transform ? transform(out) : out;
}

export function mask(value: unknown): unknown {
  if (value === undefined) return value;
  return JSON.parse(JSON.stringify(value), (_, v) => (typeof v === "string" && v ? "********" : v));
}

export function getDefaultAuth(
  { doc, storageKeyPrefix }: OpenAPIRuntime,
  options: AuthFieldsOptions,
): (data: RawRequestData) => RawRequestData {
  const requirements = getRequirements(doc, options.operation);
  const fields = createAuthFields(
    requirements[selectInitialRequirement(requirements)],
    storageKeyPrefix,
    options,
  );

  return (data) => {
    const out = structuredClone(data);
    for (const field of fields) field.provider.onRequest!(out, mask(field.defaultValue), field);
    return out;
  };
}

export function selectInitialRequirement(requirements: AuthRequirement[][]): number {
  if (requirements.length === 0) return -1;
  const idx = requirements.findIndex((req) => req.every((item) => !item.scheme.deprecated));

  return idx !== -1 ? idx : 0;
}
