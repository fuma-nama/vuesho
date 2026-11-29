// The build bundles this module into several entries, like the Vite plugin and the server, so an error of one copy of
// the class must be an error of the others: `instanceof` reads a brand rather than the prototype.
const BRAND = Symbol.for("vuesho:error");
const PREFIX = "[Vuesho] ";

/** An error of Vuesho: `[Vuesho] file:line:column: reason (code)`, where the location and the code are optional. */
export class VueshoError extends Error {
  static override [Symbol.hasInstance](value: unknown): boolean {
    if (this !== VueshoError) return Function.prototype[Symbol.hasInstance].call(this, value);
    return typeof value === "object" && value !== null && BRAND in value;
  }

  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
  readonly code?: string;

  constructor(
    readonly reason: string,
    options: { file?: string; line?: number; column?: number; code?: string; cause?: unknown } = {},
  ) {
    const { file, line, column, code, cause } = options;
    const at = file === undefined ? [] : [file, line, line === undefined ? undefined : column];
    const location = at.filter((part) => part !== undefined).join(":");

    super(
      `${PREFIX}${location && `${location}: `}${reason}${code === undefined ? "" : ` (${code})`}`,
      cause === undefined ? undefined : { cause },
    );

    this.file = file;
    this.line = line;
    this.column = column;
    this.code = code;
    Object.defineProperty(this, BRAND, { value: true });
  }
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof VueshoError) return error.reason;
  return error instanceof Error ? error.message : String(error);
}

// For an error that wraps another, so the prefix isn't repeated.
export function getErrorDetail(error: unknown): string {
  return error instanceof VueshoError ? error.message.slice(PREFIX.length) : getErrorMessage(error);
}

/** A value that JSON can't hold, as an error names it. */
export function describeValue(value: unknown): string {
  if (typeof value === "function") return "a function";
  if (typeof value === "bigint") return `the BigInt ${value}`;
  if (typeof value === "object" && value !== null)
    return `an instance of ${value.constructor?.name ?? "a class"}`;

  return String(value);
}

export function warn(reason: string): void {
  console.warn(PREFIX + reason);
}

export function toDate(value: Date | string, what: string): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new VueshoError(
      `${what} has the date ${JSON.stringify(String(value))}, which is not a date: write it like 2026-01-31.`,
    );
  }

  return date;
}
