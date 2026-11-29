// Ported from `packages/asyncapi/src/playground.tsx` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import type { Ref } from "vue";
import type { Stf } from "@vuesho/stf";
import type { OperationMessage } from "../document/schema";
import type { SecuritySchemeObject, ServerObject } from "../types";

export type ConnectionStatus = "closed" | "connecting" | "open";

export interface LogEntry {
  /** Unique in the log. */
  id: number;
  /** `error` when it can't connect. */
  type: "received" | "sent" | "opened" | "closed" | "error";
  time: number;
  /** The text of a message, the URL when opened, the reason when closed, or the error. */
  data?: string;
  /** The data of a binary message. */
  binary?: ArrayBuffer;
  /** The close code. */
  code?: number;
  /** The documented message it is. */
  message?: OperationMessage;
}

// A type alias, since the values of a form are records.
export type PlaygroundValues = {
  /** The parameters of the channel address. */
  parameters: Record<string, string>;
  /** The query of the connection URL, API keys included. */
  query: Record<string, unknown>;
  /** The values of the auth inputs, by the ID of their security scheme. */
  auth: Record<string, string | { username?: string; password?: string }>;
};

export interface Playground {
  /** The form of {@link PlaygroundValues}. */
  stf: Stf;
  /** The transport that connects to the selected server, `undefined` when none does. */
  transport: Readonly<Ref<PlaygroundTransport | undefined>>;
  /** The URL to connect to with the values of the form, `undefined` without a transport. */
  url: Readonly<Ref<string | undefined>>;
  status: Readonly<Ref<ConnectionStatus>>;
  connect: () => void;
  disconnect: () => void;
  /**
   * Sends a message, with the documented message it is. `undefined` until connected, and when the connection only
   * receives.
   */
  send: Readonly<
    Ref<((data: string | ArrayBuffer, message?: OperationMessage) => void) | undefined>
  >;
  log: Readonly<Ref<LogEntry[]>>;
  clearLog: () => void;
}

export interface PlaygroundTransport {
  /** The security schemes it applies besides API keys in the query, which become inputs of the connection panel. */
  auth?: (scheme: SecuritySchemeObject) => boolean;
  connect: (target: ConnectTarget, events: TransportEvents) => TransportConnection;
}

export interface ConnectTarget {
  /** The server URL with the address and query, for protocols that connect to a URL. */
  url: string;
  /** The selected AsyncAPI server. */
  server: ServerObject;
  /** The channel address with its parameters. */
  address: string;
  /** Query parameters from the playground form and API key credentials. */
  query: Record<string, unknown>;
  /** The auth input values, for the schemes that `auth` accepts. */
  auth: {
    scheme: SecuritySchemeObject;
    /** `{ username, password }` for `userPassword` and HTTP basic. */
    value: string | { username: string; password: string };
  }[];
}

/** `close` and `error` end the connection. */
export interface TransportEvents {
  open: () => void;
  message: (data: string | ArrayBuffer) => void;
  close: (code?: number, reason?: string) => void;
  error: (message?: string) => void;
}

export interface TransportConnection {
  /** `undefined` when it only receives, like Server-Sent Events. */
  send?: (data: string | ArrayBuffer) => void;
  close: () => void;
}
