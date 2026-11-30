/**
 * Runs at most `limit` tasks at once. The other tasks wait and start in the order they were added, each as soon as a
 * running task ends.
 */
export function createQueue(limit: number) {
  let running = 0;
  const waiting: (() => void)[] = [];

  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (running < limit) running++;
    else await new Promise<void>((resolve) => waiting.push(resolve));

    try {
      return await task();
    } finally {
      // A task that ends hands its place straight to the next waiting task, so a task added in the meantime can't
      // take it first.
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
