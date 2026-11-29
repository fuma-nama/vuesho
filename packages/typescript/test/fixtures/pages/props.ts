/** The props of a button. */
export interface ButtonProps {
  /**
   * The size, see [sizes](./sizes.md) and {@link Size}.
   *
   * ```ts
   * const size: Size = "md";
   * ```
   *
   * @defaultValue "md"
   */
  size?: Size;
  /** @deprecated use `inert` */
  disabled?: boolean;
  /**
   * Called on click, with `Array<string>` as text.
   * @param event - the event of the **click**
   * @param other thing
   * @returns whether to stop
   */
  onClick: (event: MouseEvent, other: string) => boolean;
  "aria label": string;
}

export type Size = "sm" | "md" | "lg";
