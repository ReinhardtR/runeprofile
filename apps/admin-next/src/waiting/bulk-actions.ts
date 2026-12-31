import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";

import {
  FixKnownMistakesButton,
  IgnoreAllButton,
} from "../discrepancies/handle-many.ts";
import { RemoveAllExtraButton } from "../duplicates/remove-extra.ts";
import { GiveFreeNamesButton, isFree } from "../names/give-names.ts";
import { AppRoute, type Queue } from "../routes.ts";
import type { Entry } from "./entries.ts";

/** What can be done with all of one kind. Nothing for what needs a look. */
export const BulkActions = <M>(
  h: Html.H<M>,
  options: {
    readonly show: Queue;
    readonly since: "ever" | undefined;
    readonly entries: ReadonlyArray<Entry>;
    readonly onHandledItems: (event: { readonly key: string }) => M;
  },
) => {
  const { entries, onHandledItems, show, since } = options;
  const ignored = { Handled: () => undefined };
  const group = h.div.class("flex flex-wrap items-center gap-2");
  switch (show) {
    case "names":
      return group.children(
        GiveFreeNamesButton(h, {
          key: "give",
          props: {
            items: entries.flatMap((entry) =>
              entry.queue === "names" && isFree(entry.of.wantedName)
                ? [entry.of]
                : [],
            ),
          },
          onEmit: ignored,
        }),
      );
    case "items": {
      const items = entries.flatMap((entry) =>
        entry.queue === "items" ? [entry.of] : [],
      );
      const onEmit = { Handled: onHandledItems };
      return group.children(
        FixKnownMistakesButton(h, { key: "fix", props: { items }, onEmit }),
        IgnoreAllButton(h, { key: "ignore", props: { items }, onEmit }),
      );
    }
    case "activities":
      return group.children(
        RemoveAllExtraButton(h, {
          key: "remove",
          props: {
            items: entries.flatMap((entry) =>
              entry.queue === "activities" ? [entry.of] : [],
            ),
          },
          onEmit: ignored,
        }),
        h.a
          .class(buttonClass({ variant: "ghost" }))
          .attr(
            "href",
            AppRoute.Waiting.href({
              search: { show, since: since === undefined ? "ever" : undefined },
            }),
          )
          .children(
            since === undefined ? "Look at all time" : "Only the last 30 days",
          ),
      );
    case "clan-pages":
    case "refused":
      return undefined;
  }
};
