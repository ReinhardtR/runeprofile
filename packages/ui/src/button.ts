const BASE =
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50";

const VARIANTS = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90",
  outline:
    "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
  ghost: "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
  danger:
    "border border-destructive/60 text-destructive hover:bg-destructive hover:text-destructive-foreground",
  dangerNow:
    "bg-destructive text-destructive-foreground hover:bg-destructive/90",
};
export type ButtonVariant = keyof typeof VARIANTS;

const SIZES = {
  normal: "h-control px-4",
  small: "h-control-small px-2.5",
  icon: "size-control",
  smallIcon: "size-control-small",
};
export type ButtonSize = keyof typeof SIZES;

/** The look of a button, for a `<button>` as well as a link. */
export const buttonClass = (options?: {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
}) =>
  `${BASE} ${VARIANTS[options?.variant ?? "outline"]} ${SIZES[options?.size ?? "normal"]}`;

export const linkClass =
  "text-secondary-foreground underline-offset-4 hover:underline";
