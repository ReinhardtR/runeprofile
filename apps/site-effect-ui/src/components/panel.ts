import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { PanelTheme } from "@runeprofile/runescape";

import { PanelFrame } from "./panel-frame.ts";

/**
 * The framed stone window every in-game interface sits in. The caller chains
 * its content onto it, and other sizes for wider screens.
 */
export const Panel = <M, C extends View.Children<M> = []>(
  h: Html.H<M>,
  options: {
    /** Tells the panels on a page apart. Each gets its own frame. */
    readonly name: string;
    readonly theme: PanelTheme | undefined;
    /** Centered on the top edge of the frame. */
    readonly title?: C;
  },
) =>
  h.section
    .class(
      "osrs-panel relative h-[353px] w-[260px] max-w-full p-2 shadow-md solid-text-shadow",
    )
    .attr("data-panel-theme", options.theme)
    .children(
      options.theme &&
        PanelFrame(h, { theme: options.theme, seed: options.name }),
      options.title &&
        h.h2
          .class(
            "pointer-events-none absolute inset-x-0 -top-4 z-30 text-center text-lg font-bold text-osrs-orange",
          )
          .children(options.title),
    );

/** An icon centered on a panel's top edge, with a count to the right of it. */
export const PanelCount = <M>(
  h: Html.H<M>,
  options: {
    readonly icon: string | undefined;
    readonly count: string;
    readonly class: string | undefined;
  },
) =>
  h.span
    .class("relative inline-block")
    .children(
      h.img
        .attrs({ src: options.icon, alt: "" })
        .class("size-7 object-contain drop-shadow-solid"),
      h.span
        .class(
          "absolute left-full top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap",
          options.class,
        )
        .children(options.count),
    );
