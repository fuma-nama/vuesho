// Copied from `packages/asyncapi/src/utils/server-url.ts` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import { dereference } from "@vuesho/api-docs/json-schema";
import type { ServerObject } from "../types";

export function getDefaultValues(server: ServerObject): Record<string, string> {
  const out: Record<string, string> = {};
  if (!server.variables) return out;

  for (const [k, v] of Object.entries(server.variables)) {
    const variable = dereference(v);
    if (variable.default !== undefined) out[k] = variable.default;
  }

  return out;
}

/** Fills the `{name}` variables of a template, and keeps the unknown ones. */
export function fillVariables(template: string, variables: Record<string, string>): string {
  return template.replace(/\{([^}]+)\}/g, (match, name: string) => variables[name] ?? match);
}

function getPathname(server: ServerObject, variables: Record<string, string>): string {
  const pathname = fillVariables(server.pathname ?? "", variables).replace(/\/$/, "");
  return pathname && !pathname.startsWith("/") ? `/${pathname}` : pathname;
}

/** The URL of a server, with its variables filled. */
export function resolveServerUrl(server: ServerObject, variables: Record<string, string>): string {
  return `${server.protocol}://${fillVariables(server.host, variables)}${getPathname(server, variables)}`;
}

/** The protocols that connect to a URL, whose channel address is a path of the URL. */
const urlProtocols = new Set(["ws", "wss", "http", "https"]);

/** Whether a protocol connects to a URL, whose channel address is a path of the URL. */
export function isUrlProtocol(protocol: string): boolean {
  return urlProtocols.has(protocol);
}

/** The key of the bindings of a protocol. A secure variant shares the bindings of its protocol. */
export function getBindingKey(protocol: string): string {
  switch (protocol) {
    case "wss":
      return "ws";
    case "https":
      return "http";
    case "kafka-secure":
      return "kafka";
    case "mqtts":
    case "secure-mqtt":
      return "mqtt";
    case "amqps":
      return "amqp";
    case "stomps":
      return "stomp";
    default:
      return protocol;
  }
}

/**
 * Splits the URL of a channel of a URL protocol into the part of the server and the channel address, its path. The
 * pathname of the server isn't repeated when the address already starts with it.
 */
export function getUrlParts(
  server: ServerObject,
  variables: Record<string, string>,
  address: string,
): [server: string, path: string] {
  const origin = `${server.protocol}://${fillVariables(server.host, variables)}`;
  const pathname = getPathname(server, variables);
  const path = address.startsWith("/") ? address : `/${address}`;

  if (path === "/") return [origin + pathname, pathname ? "" : "/"];
  if (!pathname || path === pathname || path.startsWith(`${pathname}/`)) return [origin, path];
  return [origin + pathname, path];
}
