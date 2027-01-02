const BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50";

const VARIANTS = {
  primary: "bg-primary text-primary-foreground hover:bg-primary-hover",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
  ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
  danger:
    "bg-destructive text-destructive-foreground hover:bg-destructive-hover",
  /** In a row that is a `group`: faint, until someone points at that row. */
  row: "text-faint-foreground group-focus-within:text-foreground group-hover:text-foreground hover:bg-muted",
  rowDanger:
    "text-faint-foreground group-focus-within:text-danger group-hover:text-danger hover:bg-destructive hover:text-destructive-foreground",
  /** For what can't be undone, next to what can. */
  quietDanger:
    "text-danger hover:bg-destructive hover:text-destructive-foreground",
};
export type ButtonVariant = keyof typeof VARIANTS;

const SIZES = {
  normal: "h-control px-4",
  small: "h-control-small px-3",
  icon: "size-control",
  smallIcon: "size-control-small",
};
export type ButtonSize = keyof typeof SIZES;

/** The look of a button, for a `<button>` as well as a link. */
export const buttonClass = (options?: {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
}) =>
  `${BASE} ${VARIANTS[options?.variant ?? "secondary"]} ${SIZES[options?.size ?? "normal"]}`;

export const linkClass = "text-link underline-offset-4 hover:underline";
