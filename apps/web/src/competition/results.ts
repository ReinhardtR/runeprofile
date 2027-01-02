import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { CompetitionPage } from "@runeprofile/contract/site/competitions";
import { boxClass } from "@runeprofile/ui/box";
import { UsersIcon } from "@runeprofile/ui/icons";
import { Note } from "@runeprofile/ui/note";
import { Nothing } from "@runeprofile/ui/nothing";
import { formatNumber } from "@runeprofile/ui/numbers";

/** Who doesn't count, and what they can still do about it. */
const unknownText = ({ unknown, status }: CompetitionPage) => {
  const players =
    unknown === 1 ? "one player" : `${formatNumber(unknown)} players`;
  return status === "running"
    ? `We have no numbers of ${players} yet. They count once they play with the RuneProfile plugin, or once we find them on the hiscores.`
    : `We have no numbers of ${players}.`;
};

/** A ranking, under what there is to know about it. */
export const Results = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  competition: CompetitionPage,
  ranking: C,
) => {
  const { status, unknown, total, clanName } = competition;
  const isOver = status === "provisional" || status === "final";
  return h.div
    .key("results")
    .class("flex flex-col gap-y-5")
    .children(
      status === "provisional" &&
        Note(h, {
          variant: "info",
          children:
            "The competition is over. We still check the results with the hiscores, so they can change for up to a day.",
        }),
      unknown > 0 &&
        h.p
          .key("unknown")
          .class("text-muted-foreground")
          .children(unknownText(competition)),
      total === 0
        ? h.div
            .key("nobody")
            .class(boxClass)
            .children(
              Nothing(h, isOver ? "Nobody took part" : "Nobody takes part", {
                icon: UsersIcon,
                hint: `We know of nobody who was in ${clanName} then.`,
              }),
            )
        : h.div.key("ranking").class("contents").children(ranking),
    );
};
