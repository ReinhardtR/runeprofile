import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Profile } from "@runeprofile/contract/site/profiles";

import {
  type LogPage,
  type OwnedItems,
  pageProgress,
  progressClass,
} from "./owned-items.ts";
import { PageList, TabList } from "./page-list.ts";
import { PageSelect } from "./page-select.ts";

/** A collection log, open on one page, inside its panel. */
export const LogView = <M, R>(
  h: Html.H<M>,
  options: {
    readonly selected: LogPage;
    readonly items: Profile["items"];
    readonly owned: OwnedItems;
    readonly onPick: (pageName: string) => M;
    /** Under the name of the page. */
    readonly counts: View.Input<M, R>;
    /** Next to how many are obtained. */
    readonly extra?: View.Input<M, R>;
    readonly grid: View.Input<M, R>;
  },
) => {
  const { selected, items, owned, onPick } = options;
  const { page } = selected;
  const progress = pageProgress(page, owned);
  return h.div
    .class(
      "flex min-w-0 flex-1 flex-col px-1.5 pb-1 pt-2 lg:h-full @xl:px-0 @xl:pb-0 @xl:pt-0.5",
    )
    .children(
      PageSelect(h, {
        props: { pageName: page.name, items },
        onEmit: ({ pageName }) => onPick(pageName),
      }),
      TabList(h, { selected, onPick }),
      h.div
        .class(
          "flex min-h-0 flex-1 border-2 border-osrs-groove @xl:border-x-0 @xl:border-b-0",
        )
        .children(
          PageList(h, { selected, owned, onPick }),
          h.div
            .class(
              "flex min-w-0 flex-1 flex-col border-osrs-groove @xl:border-l-2",
            )
            .children(
              h.header
                .class(
                  "relative border-b-2 border-osrs-groove p-1 text-game-lg leading-none",
                )
                .children(
                  h.h3
                    .class(
                      "hidden text-game-xl font-bold leading-none @xl:block",
                    )
                    .children(page.name),
                  options.counts,
                  h.div
                    .class("flex items-center justify-between")
                    .children(
                      h.p(
                        "Obtained: ",
                        h.span
                          .class(progressClass(progress) ?? "text-osrs-yellow")
                          .children(`${progress.obtained}/${progress.total}`),
                      ),
                      options.extra,
                    ),
                ),
              options.grid,
            ),
        ),
    );
};
