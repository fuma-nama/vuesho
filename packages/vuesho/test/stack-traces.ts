/**
 * Runs `run` with the stack traces of V8, as `vuesho build` runs. The build names where the config threw from the stack,
 * which Node maps to the lines of the config through its source maps, and Vitest replaces `Error.prepareStackTrace`,
 * which turns them off.
 */
export async function withNodeStackTraces<T>(run: () => Promise<T>): Promise<T> {
  const own = Error.prepareStackTrace;
  Reflect.deleteProperty(Error, "prepareStackTrace");

  try {
    return await run();
  } finally {
    Error.prepareStackTrace = own;
  }
}
