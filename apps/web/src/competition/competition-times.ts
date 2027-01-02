import type { Html } from "effect/ui/html";

import type {
  Competition,
  CompetitionStatus,
} from "@runeprofile/contract/site/competitions";
import { Tag, type TagColor } from "@runeprofile/ui/tag";

import { statusNow, timeText } from "./times.ts";

const TAGS: Record<CompetitionStatus, readonly [string, TagColor]> = {
  planned: ["Planned", "plain"],
  running: ["Running", "success"],
  provisional: ["Not final yet", "warning"],
  final: ["Final", "mark"],
};

/** How far a competition is, and how long it still takes. */
export const CompetitionTimes = <M>(
  h: Html.H<M>,
  competition: Pick<Competition, "startsAt" | "endsAt" | "status">,
  now: number | null,
) =>
  h.div
    .class("flex flex-wrap items-center gap-x-3 gap-y-1")
    .children(
      Tag(
        h,
        ...TAGS[
          now === null ? competition.status : statusNow(competition, now)
        ],
      ),
      now !== null &&
        h.span.class("font-semibold").children(timeText(competition, now)),
    );
