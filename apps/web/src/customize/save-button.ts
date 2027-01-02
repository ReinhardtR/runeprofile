import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";

/** On a phone it stays in reach, as the choices are longer than the screen. */
export const SaveButton = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly isDisabled: boolean;
    /** Nothing to save, so it doesn't have to stay in reach. */
    readonly isSaved?: boolean;
    readonly onSave: M;
    /** Why the last try didn't work. */
    readonly problem: string | undefined;
  },
) =>
  h.div
    .attr("data-save-bar", options.isSaved === true ? undefined : "")
    .class(
      "flex flex-col gap-y-2",
      options.isSaved !== true &&
        "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:border-t max-lg:bg-card max-lg:px-5 max-lg:py-3",
    )
    .children(
      options.problem !== undefined &&
        h.p
          .attr("role", "alert")
          .class("text-danger")
          .children(options.problem),
      h.button
        .attr("type", "button")
        .disabled(options.isDisabled)
        .on("click", options.onSave)
        .class(buttonClass({ variant: "primary" }))
        .children(options.label),
    );
