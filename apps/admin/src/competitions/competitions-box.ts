import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import { boxClass } from "@runeprofile/ui/box";
import { formatDate } from "@runeprofile/ui/dates";
import { plural } from "@runeprofile/ui/numbers";
import { Tag, type TagColor } from "@runeprofile/ui/tag";

import { actionButton } from "../components/action-button.ts";
import { PlayerLink } from "../components/player-link.ts";
import { Row } from "../components/row.ts";
import { type ListedCompetition, SeenCompetition } from "./competitions-api.ts";
import { DeleteCompetition } from "./queries.ts";

const STATUS: Record<
  ListedCompetition["status"],
  readonly [text: string, color: TagColor]
> = {
  planned: ["Planned", "plain"],
  running: ["Running", "success"],
  ended: ["Ended", "plain"],
};

const DeleteButton = actionButton({
  name: "DeleteButton",
  props: Schema.Struct({
    ...SeenCompetition.fields,
    playerCount: Schema.Finite,
  }),
  variant: "quietDanger",
  size: "small",
  label: () => "Delete",
  fullLabel: ({ title }) => `Delete ${title}`,
  ask: ({ clanName, playerCount, title }) => ({
    title: `Delete ${title}?`,
    description:
      playerCount === 0
        ? `This competition of ${clanName} is gone for good.`
        : `This competition of ${clanName} is gone for good, with the results of ${plural(playerCount, "player")}.`,
    isDangerous: true,
  }),
  run: ({ playerCount: _, ...payload }) => DeleteCompetition.make({ payload }),
  done: ({ title }) => `Deleted ${title}`,
});

export const CompetitionsBox = <M>(
  h: Html.H<M>,
  clanName: string,
  competitions: ReadonlyArray<ListedCompetition>,
) =>
  h.section
    .key("competitions")
    .class(boxClass, "flex flex-col gap-2")
    .children(
      h.h2.class("text-title").children("Competitions"),
      competitions.length === 0
        ? h.p
            .key("none")
            .class("text-muted-foreground")
            .children("It never had one.")
        : h.ul.key("list").children(
            competitions.map((competition) => {
              const { id, maker, playerCount, status, title } = competition;
              const { endsAt, startsAt } = competition;
              return Row(h, {
                key: `${id}`,
                title: [
                  h.span
                    .key("title")
                    .class("font-semibold break-words")
                    .children(title),
                  Tag(h, ...STATUS[status]).key("status"),
                ],
                details: [
                  h.span
                    .key("times")
                    .children(
                      `${formatDate(startsAt)} to ${formatDate(endsAt)}`,
                    ),
                  h.span.key("players").children(plural(playerCount, "player")),
                  maker !== null &&
                    h.span
                      .key("maker")
                      .class("inline-flex items-center gap-x-2")
                      .children("by", PlayerLink(h, maker)),
                ],
                actions: [
                  DeleteButton(h, {
                    key: `delete ${id}`,
                    props: {
                      id,
                      clanName,
                      title,
                      startsAt,
                      endsAt,
                      playerCount,
                    },
                  }),
                ],
              });
            }),
          ),
    );
