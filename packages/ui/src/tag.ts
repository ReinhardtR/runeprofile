import type { Html } from "effect/ui/html";

const COLORS = {
  plain: "bg-muted-foreground/15 text-muted-foreground",
  mark: "bg-mark/15 text-mark",
  warning: "bg-warning/15 text-warning",
  danger: "bg-danger/15 text-danger",
  success: "bg-success/15 text-success",
};
export type TagColor = keyof typeof COLORS;

/** One or two words about what is next to it. */
export const Tag = <M>(h: Html.H<M>, text: string, color: TagColor = "plain") =>
  h.span
    .class(
      "inline-flex items-center rounded-tag px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
      COLORS[color],
    )
    .children(text);
