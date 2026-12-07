import { VueshoError } from "../site/error";

// Only `serializePageTree()` of the bundled content loader reaches it, which Vuesho replaces with its own.
export function renderToString(): never {
  throw new VueshoError("React is not available in vuesho.");
}
