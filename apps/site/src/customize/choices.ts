import { Struct } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

const Option = <M>(h: Html.H<M>, isPicked: boolean) =>
  h.button
    .attrs({ type: "button", "aria-pressed": `${isPicked}` })
    .class(
      "min-h-9 w-full cursor-pointer rounded-md border px-2.5 py-1 text-left text-xs hover:border-primary",
      isPicked && "border-primary bg-primary/15",
    );

/** Pictures of one kind of cosmetic, to pick one from or none. */
export const Choices = <M, T extends string, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    readonly labels: Readonly<Record<T, string>>;
    readonly picked: T | undefined;
    readonly onPick: (picked: T | undefined) => M;
    readonly render: (option: T, label: string) => C;
  },
) => {
  const { title, labels, picked, onPick, render } = options;
  return h.section.children(
    h.h2.class("mb-2 font-semibold").children(title),
    h.div.class("grid grid-cols-2 gap-1.5").children(
      Option(h, !picked)
        .attr("aria-label", `${title}: None`)
        .on("click", onPick(undefined))
        .children("None"),
      Struct.keys(labels).map((option) =>
        Option(h, option === picked)
          .key(option)
          .on("click", onPick(option))
          .children(render(option, labels[option])),
      ),
    ),
  );
};
