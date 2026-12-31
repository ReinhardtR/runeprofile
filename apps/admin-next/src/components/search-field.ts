import type { Html } from "effect/ui/html";

import { SearchIcon } from "@runeprofile/ui/icons";
import { inputClass } from "@runeprofile/ui/input";

/** Leaves only what fits of what is below it. The label is "Find a …". */
export const SearchField = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly value: string;
    readonly onUpdate: (value: string) => M;
  },
) =>
  h.div.class("relative w-64 max-w-full shrink-0").children(
    SearchIcon(h).class(
      "pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint-foreground",
    ),
    h.input
      .class(inputClass, "pl-9")
      .attrs({
        type: "search",
        "aria-label": options.label,
        placeholder: options.label,
      })
      .value(options.value)
      .on("input", ({ value }) => options.onUpdate(value)),
  );
