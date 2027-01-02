import type { Html } from "effect/ui/html";

/** A player large, over a row of cells to pick another one. */
export const stageClass =
  "@container relative isolate overflow-hidden rounded-box border bg-card";

export const stageTextClass =
  "font-runescape text-game leading-5 text-osrs-yellow solid-text-shadow";

/** Behind a player without a picture of their own. */
export const StageLight = <M>(h: Html.H<M>) =>
  h.div.class(
    "absolute inset-0 bg-[radial-gradient(ellipse_at_50%_60%,var(--color-muted),transparent_60%)]",
  );

export const stageCellClass = "relative flex min-w-0 grow px-2.5 py-3.5";

/** Goes under what is in the cell, and fills it. */
export const stagePickClass =
  "absolute inset-0 cursor-pointer border-t-2 border-transparent -outline-offset-2 hover:bg-muted/50 aria-pressed:border-mark aria-pressed:bg-muted";

/** A click on it picks the cell. Only links are for themselves. */
export const stageCellContentClass =
  "pointer-events-none relative flex min-w-0 flex-1 flex-col justify-center gap-y-2.5 [&_a]:pointer-events-auto";
