export enum Tone {
  Info = "info",
  Warn = "warn",
}

export interface Item {
  label: string;
  children?: Item[];
}
