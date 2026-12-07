export async function withNodeStackTraces<T>(run: () => Promise<T>): Promise<T> {
  const own = Error.prepareStackTrace;
  Reflect.deleteProperty(Error, "prepareStackTrace");

  try {
    return await run();
  } finally {
    Error.prepareStackTrace = own;
  }
}
