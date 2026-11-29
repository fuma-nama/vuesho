// The props of a button, whose table opens the TypeScript page, `content/typescript.md`.
export interface ButtonProps {
  /** The button's text. */
  label: string;
  /** The button's size. @defaultValue "md" */
  size?: "sm" | "md" | "lg";
  /** Disables the button, so clicks do nothing. */
  disabled?: boolean;
}
