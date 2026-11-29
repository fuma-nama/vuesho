import { isPlainObject } from "@vuesho/stf";

export interface ResponseError {
  message: string;
  /** Like `customer.orders.0.total`. */
  path?: string;
  /** Like `3:5`. */
  location?: string;
}

/** The `errors` of a GraphQL response. */
export function getResponseErrors(body: unknown): ResponseError[] {
  const out: ResponseError[] = [];
  if (!isPlainObject(body) || !Array.isArray(body.errors)) return out;

  for (const item of body.errors) {
    if (!isPlainObject(item)) continue;
    const { message, path, locations } = item;
    const location = Array.isArray(locations) ? locations[0] : undefined;

    out.push({
      message: typeof message === "string" ? message : JSON.stringify(message),
      path: Array.isArray(path) ? path.join(".") : undefined,
      location: isPlainObject(location) ? `${location.line}:${location.column}` : undefined,
    });
  }

  return out;
}
