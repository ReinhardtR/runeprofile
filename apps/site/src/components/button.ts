const BASE =
  "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 cursor-pointer";

const VARIANTS = {
  none: "",
  default: "bg-primary text-primary-foreground shadow hover:bg-primary/90",
  outline:
    "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground",
  secondary:
    "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80",
  ghost: "hover:bg-accent hover:text-accent-foreground",
  link: "underline-offset-4 hover:underline",
};

const SIZES = {
  default: "h-9 px-4 py-2",
  lg: "h-10 px-8",
  icon: "h-9 w-9",
  none: "",
};

/** The look of a button, for a `<button>` as well as a link. */
export const buttonClass = (options?: {
  readonly variant?: keyof typeof VARIANTS;
  readonly size?: keyof typeof SIZES;
}) =>
  `${BASE} ${VARIANTS[options?.variant ?? "default"]} ${SIZES[options?.size ?? "default"]}`;
