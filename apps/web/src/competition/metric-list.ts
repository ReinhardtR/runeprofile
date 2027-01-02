import type { Html } from "effect/ui/html";

import { GameIcon } from "@runeprofile/ui/game-icon";
import { Tips } from "@runeprofile/ui/tips";

import { metricIcon, shownMetrics } from "./metrics.ts";

const MOST_NAMES = 5;

const Icon = <M>(h: Html.H<M>, name: string) =>
  GameIcon(h, { src: metricIcon(name), alt: "", size: 20, class: "shrink-0" });

const Names = <M>(h: Html.H<M>, names: ReadonlyArray<string>) =>
  names.map((name) =>
    h.li
      .key(name)
      .class("flex items-center gap-x-1.5")
      .children(Icon(h, name), name),
  );

/** Everything that counts. When it's a lot only icons, with the names in a tip. */
export const MetricList = <M>(h: Html.H<M>, metrics: ReadonlyArray<string>) => {
  const shown = shownMetrics(metrics);
  if (shown.length <= MOST_NAMES) {
    return h.ul
      .attr("aria-label", "What counts")
      .class("flex flex-wrap gap-x-4 gap-y-1.5")
      .children(Names(h, shown));
  }
  return Tips(h, {
    props: { delay: 150, closeOnClick: false },
    view: (tips) =>
      h.div.class("flex").children(
        tips
          .trigger(h.button.id(h.id("metrics", "names")))
          .attrs({
            type: "button",
            "aria-label": `What counts: ${shown.join(", ")}`,
          })
          .class("flex cursor-default! flex-wrap gap-x-2 gap-y-1.5")
          .children(shown.map((name) => Icon(h, name))),
        tips
          .positioner(h.div)
          .children(
            tips
              .popup(h.div.class("max-w-[calc(100vw-2rem)]"))
              .children(
                h.ul
                  .class("grid grid-cols-2 gap-x-5 gap-y-1")
                  .children(Names(h, shown)),
              ),
          ),
      ),
  });
};

/** In a row of a list: the first few, and how many more. */
export const MetricIcons = <M>(
  h: Html.H<M>,
  metrics: ReadonlyArray<string>,
  most: number,
) => {
  const shown = shownMetrics(metrics);
  const icons = shown.length > most ? shown.slice(0, most - 1) : shown;
  return h.ul
    .attr("aria-label", "What counts")
    .class("flex shrink-0 items-center gap-x-1.5 text-muted-foreground")
    .children(
      icons.map((name) =>
        h.li
          .key(name)
          .attr("title", name)
          .children(
            GameIcon(h, { src: metricIcon(name), alt: name, size: 20 }),
          ),
      ),
      icons.length < shown.length &&
        h.li
          .key("more")
          .attr("title", shown.slice(icons.length).join(", "))
          .class("text-xs")
          .children(`+${shown.length - icons.length}`),
    );
};
