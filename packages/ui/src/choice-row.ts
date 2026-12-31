import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** A few words to pick one of, for what is shown under them. */
export const ChoiceRow = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly choices: ReadonlyArray<{
      readonly label: string;
      readonly icon?: View.Content<M>;
      readonly isPicked: boolean;
      readonly onPick: M;
    }>;
  },
) =>
  h.div
    .class("flex max-w-full overflow-x-auto [scrollbar-width:none]")
    .attrs({ role: "group", "aria-label": options.label })
    .children(
      options.choices.map(({ icon, isPicked, label, onPick }) =>
        h.button
          .key(label)
          .class(
            "flex h-control-small shrink-0 items-center gap-2 rounded-control px-2.5 text-xs font-semibold text-muted-foreground -outline-offset-2 hover:text-foreground aria-pressed:bg-picked aria-pressed:text-foreground",
          )
          .attrs({ type: "button", "aria-pressed": `${isPicked}` })
          .on("click", onPick)
          .children(icon, label),
      ),
    );
