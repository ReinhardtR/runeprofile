import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { CompetitionStatus } from "@runeprofile/contract/site/competitions";
import { Tag, type TagColor } from "@runeprofile/ui/tag";

import { clock } from "../browser/clock.ts";
import { momentText, statusNow, timeText } from "./times.ts";

const Message = UiSchema.TaggedEnum({ Ticked: { now: Schema.Finite } });

const TAGS: Record<CompetitionStatus, readonly [string, TagColor]> = {
  planned: ["Planned", "plain"],
  running: ["Running", "success"],
  provisional: ["Provisional", "warning"],
  final: ["Final", "mark"],
};

/** How far a competition is, and how long it still takes. */
export const CompetitionTimes = Html.component({
  name: "CompetitionTimes",
  props: Schema.Struct({
    startsAt: Schema.String,
    endsAt: Schema.String,
    status: CompetitionStatus,
  }),
  // Null until the browser takes over. The server has another clock, and
  // doesn't know where the visitor is.
  model: Schema.Struct({ now: Schema.NullOr(Schema.Finite) }),
  message: Message,
  restore: false,
}).make({
  init: () => ({ now: null }),
  update: { Ticked: (_, { now }) => ({ now }) },
  subscriptions: () => [clock("15 seconds", (now) => Message.Ticked({ now }))],
  view: (h, { now }) => {
    const { startsAt, endsAt, status } = h.props;
    const isLocal = now !== null;
    const [text, color] = TAGS[isLocal ? statusNow(h.props, now) : status];
    return h.div.class("flex flex-wrap items-center gap-x-3 gap-y-1").children(
      Tag(h, text, color),
      isLocal &&
        h.span
          .key("left")
          .class("font-semibold")
          .children(timeText(h.props, now)),
      h.span
        .key("dates")
        .class("text-muted-foreground")
        .children(
          h.time
            .attr("datetime", startsAt)
            .class("whitespace-nowrap")
            .children(momentText(startsAt, isLocal)),
          " – ",
          h.time
            .attr("datetime", endsAt)
            .class("whitespace-nowrap")
            .children(momentText(endsAt, isLocal)),
        ),
    );
  },
});
