export type ConnectionStatus = "closed" | "connecting" | "open";

export interface LogEntryBase {
  /** Unique in the log. */
  id: number;
  time: number;
}
