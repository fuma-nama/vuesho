import type { LogEntryBase } from "./types";

export { default as StatusDot } from "./StatusDot.vue";
export { default as LogTime } from "./LogTime.vue";
export { default as LogList } from "./LogList.vue";
export { default as StatusEntry } from "./StatusEntry.vue";
export { default as DataEntry } from "./DataEntry.vue";
export type { ConnectionStatus, LogEntryBase } from "./types";

/** A busy connection can send many messages, so older entries are dropped. */
const maxEntries = 500;
let nextId = 0;

/** Gives an update of a log that adds an entry happening now. */
export function addLogEntry<T extends LogEntryBase>(entry: Omit<T, "id" | "time">) {
  const item = { ...entry, id: nextId++, time: Date.now() } as T;
  return (log: T[]) => [...(log.length < maxEntries ? log : log.slice(1)), item];
}
