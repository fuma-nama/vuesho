// Copied from `packages/asyncapi/src/utils/server-url.ts` of Fumadocs.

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

export function fillVariables(template: string, variables: Record<string, string>): string {
  return template.replace(/\{([^}]+)\}/g, (match, name: string) => variables[name] ?? match);
}

function getPathname(server: ServerObject, variables: Record<string, string>): string {
  let pathname = fillVariables(server.pathname ?? "", variables);
  // An endpoint keeps its trailing slash, since a server may tell `/events/` apart from `/events`.
  if (!isUrlProtocol(server.protocol)) pathname = pathname.replace(/\/$/, "");
  return pathname && !pathname.startsWith("/") ? `/${pathname}` : pathname;
}

export function resolveServerUrl(server: ServerObject, variables: Record<string, string>): string {
  return `${server.protocol}://${fillVariables(server.host, variables)}${getPathname(server, variables)}`;
}

const urlProtocols = new Set(["ws", "wss", "http", "https"]);

export function isUrlProtocol(protocol: string): boolean {
  return urlProtocols.has(protocol);
}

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

export function getUrlParts(
  server: ServerObject,
  variables: Record<string, string>,
  address: string,
): [server: string, path: string] {
  const origin = `${server.protocol}://${fillVariables(server.host, variables)}`;
  const pathname = getPathname(server, variables);
  const path = address.startsWith("/") ? address : `/${address}`;

  const base = pathname.replace(/\/$/, "");

  if (path === "/") return base ? [origin + pathname, ""] : [origin, "/"];
  if (!base || path === base || path.startsWith(`${base}/`)) return [origin, path];
  return [origin + base, path];
}
