import { Effect } from "effect";
import { Component, Mount, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { CloseIcon, LoaderIcon, SearchIcon } from "./icons.ts";
import { inputClass } from "./input.ts";

export const searchInputClass = `${inputClass} px-9`;

/** The button goes with the text, so without this the focus is nowhere. */
const CursorToField = Mount.make(
  "CursorToField",
  {},
  (button: HTMLButtonElement) => {
    const field = button.parentElement?.querySelector("input");
    const onClick = () => field?.focus();
    return Effect.acquireRelease(
      Effect.sync(() => button.addEventListener("click", onClick)),
      () => Effect.sync(() => button.removeEventListener("click", onClick)),
    ).pipe(Effect.as(Component.noop));
  },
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
  return h.div.class("relative w-full sm:max-w-sm").children(
    (isSearching ? LoaderIcon(h).class("animate-spin") : SearchIcon(h)).class(
      "pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-faint-foreground",
    ),
    input,
    onClear !== undefined &&
      h.button
        .attrs({ type: "button", "aria-label": "Clear" })
        // Otherwise a phone puts its keyboard away and brings it back.
        .on("mousedown", () => undefined, { preventDefault: "always" })
        .on("click", onClear)
        .onMount(CursorToField())
        .class(
          "absolute inset-y-0 right-0 grid w-9 place-items-center text-muted-foreground hover:text-foreground",
        )
        .children(CloseIcon(h).class("size-4")),
  );
};

/** Leaves only what fits of what is below it. The label is "Find a …". */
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
      .attrs({ type: "search", placeholder: label, "aria-label": label })
      .value(value)
      .on("input", ({ value }) => onType(value))
      .class(searchInputClass, "[&::-webkit-search-cancel-button]:hidden"),
    onClear: value === "" ? undefined : onType(""),
  });
};
