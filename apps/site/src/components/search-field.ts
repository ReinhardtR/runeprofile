import type { Html } from "effect/ui/html";

import { CloseIcon, SearchIcon } from "@runeprofile/ui/icons";
import { inputClass } from "@runeprofile/ui/input";

/** For a word that what is under it has to have. */
export const SearchField = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly value: string;
    readonly onType: (value: string) => M;
  },
) => {
  const { label, value, onType } = options;
  return h.div.class("relative sm:max-w-sm").children(
    SearchIcon(h).class(
      "pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint-foreground",
    ),
    h.input
      .attrs({ type: "text", placeholder: label, "aria-label": label })
      .prop("value", value)
      .on("input", ({ value }) => onType(value))
      .class(inputClass, "px-9"),
    value !== "" &&
      h.button
        .attrs({ type: "button", "aria-label": "Clear" })
        .on("click", onType(""))
        .class(
          "absolute inset-y-0 right-0 grid w-9 place-items-center text-muted-foreground hover:text-foreground",
        )
        .children(CloseIcon(h).class("size-4")),
  );
};
