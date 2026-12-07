export interface ButtonProps {
  /** The button's text. */
  label: string;
  /** The button's size. @defaultValue "md" */
  size?: "sm" | "md" | "lg";
  /** Disables the button, so clicks do nothing. */
  disabled?: boolean;
}
