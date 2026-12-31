import type { Html } from "effect/ui/html";

const COLORS = {
  plain: "border-border bg-muted text-muted-foreground",
  warning: "border-warning/50 text-warning",
  danger: "border-destructive/50 text-destructive",
  success: "border-success/50 text-success",
};

/** One or two words about what is next to it. */
export const Tag = <M>(
  h: Html.H<M>,
  text: string,
  color: keyof typeof COLORS = "plain",
) =>
  h.span
    .class(
      "inline-flex items-center rounded-tag border px-1.5 py-0.5 text-xs whitespace-nowrap",
      COLORS[color],
    )
    .children(text);
