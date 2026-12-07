import { isPlainObject } from "@vuesho/stf";

export interface ResponseError {
  message: string;
  path?: string;
  location?: string;
}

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
