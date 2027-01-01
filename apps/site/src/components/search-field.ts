import { Effect } from "effect";
import { Component, Mount, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { CloseIcon, LoaderIcon, SearchIcon } from "@runeprofile/ui/icons";
import { inputClass } from "@runeprofile/ui/input";

export const searchInputClass = `${inputClass} px-9`;

/**
 * Puts the cursor behind what a field starts with. Not where a finger does the
 * work: there it brings up the keyboard, over what was found.
 */
export const TakeCursor = Mount.make(
  "TakeCursor",
  {},
  (field: HTMLInputElement) =>
    Effect.sync(() => {
      const end = field.value.length;
      if (end > 0 && window.matchMedia("(pointer: fine)").matches) {
        field.focus({ preventScroll: true });
        field.setSelectionRange(end, end);
      }
      return Component.noop;
    }),
);

/** What is in and around every field that searches. */
export const SearchFrame = <M, R = never>(
  h: Html.H<M>,
  options: {
    readonly input: View.Content<M, R>;
    readonly isSearching?: boolean;
    /** Left out when there is nothing to clear. */
    readonly onClear?: M | undefined;
  },
) => {
  const { input, isSearching, onClear } = options;
  return h.div.class("relative sm:max-w-sm").children(
    (isSearching ? LoaderIcon(h).class("animate-spin") : SearchIcon(h)).class(
      "pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-faint-foreground",
    ),
    input,
    onClear !== undefined &&
      h.button
        .attrs({ type: "button", "aria-label": "Clear" })
        // The cursor stays in the field.
        .on("mousedown", () => undefined, { preventDefault: "always" })
        .on("click", onClear)
        .class(
          "absolute inset-y-0 right-0 grid w-9 place-items-center text-muted-foreground hover:text-foreground",
        )
        .children(CloseIcon(h).class("size-4")),
  );
};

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
  return SearchFrame(h, {
    input: h.input
      .attrs({ type: "text", placeholder: label, "aria-label": label })
      .prop("value", value)
      .on("input", ({ value }) => onType(value))
      .class(searchInputClass),
    onClear: value === "" ? undefined : onType(""),
  });
};
