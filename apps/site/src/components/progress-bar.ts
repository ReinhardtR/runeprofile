import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

const TONES = {
  red: "bg-osrs-red",
  low: "bg-osrs-diary-low",
  medium: "bg-osrs-diary-med",
  high: "bg-osrs-diary-high",
  yellow: "bg-osrs-yellow",
  green: "bg-osrs-green",
  points:
    "bg-[linear-gradient(rgb(25,100,25),rgb(40,155,40)_20%,rgb(65,210,65)_45%_55%,rgb(40,155,40)_80%,rgb(25,100,25))]",
  shimmer: "shimmer-bar",
};
export type ProgressTone = keyof typeof TONES;

/** A bar with a black outline, optionally notched into equal segments. */
export const ProgressBar = <M, C extends View.Children<M> = []>(
  h: Html.H<M>,
  options: {
    readonly value: number;
    readonly max: number;
    readonly tone: ProgressTone;
    readonly segments?: number;
    readonly class: string;
    /** Drawn centered on top of the bar. */
    readonly children?: C;
  },
) => {
  const { value, max, segments = 1 } = options;
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return h.div
    .class(
      "relative w-full overflow-hidden border-2 border-black",
      options.class,
    )
    .attrs({
      role: "progressbar",
      "aria-valuenow": `${value}`,
      "aria-valuemin": "0",
      "aria-valuemax": `${max}`,
    })
    .children(
      h.div
        .class("h-full", TONES[options.tone])
        .style({ width: `${percent}%` }),
      Array.from({ length: segments - 1 }, (_, i) =>
        h.div
          .key(`${i}`)
          .class("absolute inset-y-0 w-0.5 bg-black")
          .style({ left: `${((i + 1) / segments) * 100}%` }),
      ),
      options.children &&
        h.div
          .class("absolute inset-0 flex items-center justify-center")
          .children(options.children),
    );
};
