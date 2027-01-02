import type { Html } from "effect/ui/html";

import {
  FixKnownMistakesButton,
  IgnoreAllButton,
} from "../discrepancies/handle-many.ts";
import { DoubleSearchBar } from "../duplicates/double-search-bar.ts";
import { GiveFreeNamesButton, isFree } from "../names/give-names.ts";
import type { Queue } from "../routes.ts";
import type { Entry } from "./entries.ts";

/** What can be done with all of one kind. Nothing for what needs a look. */
export const BulkActions = <M>(
  h: Html.H<M>,
  options: {
    readonly show: Queue;
    readonly entries: ReadonlyArray<Entry>;
    readonly onHandledItems: (event: { readonly key: string }) => M;
  },
) => {
  const { entries, onHandledItems, show } = options;
  const group = h.div.class("flex flex-wrap items-center gap-x-4 gap-y-2");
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
          onEmit: { Handled: () => undefined },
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
      return DoubleSearchBar(h, { key: "double" });
    case "clan-claims":
    case "clan-pages":
    case "refused":
      return undefined;
  }
};
