import type { Query } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { ListedCompetition } from "@runeprofile/contract/site/competitions";

import { MoreButton } from "../components/more-button.ts";
import {
  EndedList,
  PlannedList,
  RunningCompetition,
  byStatus,
} from "./competition-list.ts";

const Heading = <M>(h: Html.H<M>, text: string) =>
  h.h2.class("mb-3 text-title").children(text);

/** What is going on first, then what comes, then what was. */
export const CompetitionOverview = <M>(
  h: Html.H<M>,
  options: Parameters<typeof RunningCompetition>[2] & {
    readonly competitions: ReadonlyArray<ListedCompetition>;
    readonly more: Query.More<unknown>;
    readonly onMore: M;
  },
) => {
  const { competitions, more, onMore, ...list } = options;
  const { running, planned, ended } = byStatus(competitions, list.now);
  return [
    running.length > 0 &&
      h.div
        .key("running")
        .class("flex flex-col gap-y-4")
        .children(
          running.map((competition) =>
            RunningCompetition(h, competition, list),
          ),
        ),
    planned.length > 0 &&
      h.section
        .key("planned")
        .children(Heading(h, "Coming up"), PlannedList(h, planned, list)),
    ended.length > 0 &&
      h.section
        .key("ended")
        .children(
          Heading(h, "Earlier"),
          h.div
            .class("flex flex-col gap-y-4")
            .children(
              EndedList(h, ended, list),
              MoreButton(h, { more, onClick: onMore }),
            ),
        ),
  ];
};
