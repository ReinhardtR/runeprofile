import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { SearchFrame, searchInputClass } from "@runeprofile/ui/search-field";

import { TakeCursor } from "../browser/take-cursor.ts";
import { containerClass } from "./container.ts";
import { Footer } from "./footer.ts";
import { Header } from "./header.ts";
import { markStatus } from "./page-status.ts";

/** What else there may be to know, under the field. */
export const Hint = <M>(h: Html.H<M>, question?: string) =>
  h.div
    .class("flex flex-col gap-y-1 border-t pt-4 text-muted-foreground")
    .children(
      question !== undefined &&
        h.h2.class("font-semibold text-foreground").children(question),
    );

/** For an address with nothing behind it, and the way to what there is. */
export const NotFound = <M, R = never>(
  h: Html.H<M>,
  options: {
    /** What the one who came here was looking for. */
    readonly kind?: "profile" | "clan" | "group";
    readonly name?: string;
    /** For what has no name to look for. */
    readonly title?: string;
    readonly search: {
      readonly label: string;
      /** The page that searches. */
      readonly action: string;
    };
    readonly hints?: View.Input<M, R>;
  },
) => {
  const { kind, title = "Page not found", search, hints } = options;
  const name = options.name?.trim() ?? "";
  return markStatus(h, 404).children(
    Header(h, {}),
    h.main.class(containerClass, "min-h-svh pt-10 pb-16 md:pt-16").children(
      h.div.class("mx-auto flex max-w-lg flex-col gap-y-5").children(
        h.div
          .class("flex flex-col gap-y-1")
          .children(
            h.h1
              .class("text-page text-mark [overflow-wrap:anywhere]")
              .children(kind ? `No ${kind} called ${name || "that"}` : title),
            kind &&
              h.p
                .class("text-muted-foreground")
                .children("Is the name spelled right?"),
          ),
        // A form, so it also works before the code is there.
        h.form
          .attrs({ action: search.action, role: "search" })
          .class("flex gap-x-2")
          .children(
            SearchFrame(h, {
              input: h.input
                .attrs({
                  type: "text",
                  name: "q",
                  value: name,
                  placeholder: search.label,
                  "aria-label": search.label,
                  autocomplete: "off",
                  autocapitalize: "none",
                  spellcheck: "false",
                  enterkeyhint: "search",
                })
                .onMount(TakeCursor())
                .class(searchInputClass),
            }).class("min-w-0 max-w-none! flex-1"),
            h.button
              .attr("type", "submit")
              .class(buttonClass({ variant: "primary" }))
              .children("Search"),
          ),
        hints,
      ),
    ),
    Footer(h),
  );
};
