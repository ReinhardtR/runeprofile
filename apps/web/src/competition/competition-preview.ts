import { DateTime, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import {
  CompetitionStatus,
  Leader,
} from "@runeprofile/contract/site/competitions";
import { boxClass } from "@runeprofile/ui/box";
import { formatNumber } from "@runeprofile/ui/numbers";
import { Skeleton } from "@runeprofile/ui/skeleton";

import { Now } from "../browser/now.ts";
import { inOrder } from "../clan/members.ts";
import { GetMembersWithoutProfile } from "../clan/queries.ts";
import { CompetitionTimes } from "./competition-times.ts";
import { CompetitorName } from "./competitor-name.ts";
import { GetOwnMembers } from "./manage-api.ts";
import { MetricList } from "./metric-list.ts";
import { gainedText } from "./metrics.ts";
import { millisOf, momentText } from "./times.ts";

const FIRST = 3;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/** It runs from when someone is done here, so a week is still a week by then. */
const fromStart = (now: number | null, endsAt: string) => {
  if (now === null) return null;
  const left = millisOf(endsAt) - now;
  return left < DAY ? now : millisOf(endsAt) - Math.round(left / HOUR) * HOUR;
};

const clanOf = ({
  props: { clanName, standing },
}: {
  readonly props: {
    readonly clanName: string;
    readonly standing?: unknown;
  };
}) => (standing === undefined ? { params: { name: clanName } } : undefined);

/** What the clan gets to see of a competition, while someone fills it in. */
export const CompetitionPreview = Html.component({
  name: "CompetitionPreview",
  props: Schema.Struct({
    clanName: Schema.String,
    title: Schema.String,
    metrics: Schema.Array(Schema.String),
    /** Left out to start right away. */
    startsAt: Schema.optional(Schema.String),
    /** Left out until it's filled in. */
    endsAt: Schema.optional(Schema.String),
    /** Of one that started. */
    standing: Schema.optional(
      Schema.Struct({ total: Schema.Finite, leaders: Schema.Array(Leader) }),
    ),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { now: Now },
  queries: {
    members: {
      query: GetOwnMembers,
      args: ({ props: { clanName, standing } }) =>
        standing === undefined ? { clanName } : undefined,
    },
    others: { query: GetMembersWithoutProfile, args: clanOf },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { title, metrics, startsAt, endsAt, standing } = h.props;
    const { now } = h.reads;
    const { members, others } = h.queries;
    const start =
      startsAt ??
      (now === null ? undefined : DateTime.formatIso(DateTime.makeUnsafe(now)));
    const status: CompetitionStatus =
      now !== null && start !== undefined && millisOf(start) > now
        ? "planned"
        : "running";
    const isRight =
      start !== undefined &&
      endsAt !== undefined &&
      millisOf(endsAt) > millisOf(start);
    const clan = Option.getOrUndefined(
      AsyncResult.value(AsyncResult.all({ members, others })),
    );
    const isLoading =
      !standing &&
      !clan &&
      !AsyncResult.isFailure(members) &&
      !AsyncResult.isFailure(others);
    const everyone =
      clan &&
      [
        ...inOrder(clan.members.members).map(
          ({ username, accountType, perks }) => ({
            username,
            profile: { accountType, perks },
          }),
        ),
        ...clan.others.members.map(({ name }) => ({
          username: name,
          profile: null,
        })),
      ].map((player, index) => ({ ...player, rank: index + 1, gained: 0 }));
    const total = standing?.total ?? everyone?.length ?? 0;
    const first = standing?.leaders ?? everyone?.slice(0, FIRST) ?? [];
    const Faint = h.p.class("text-faint-foreground");

    return h.section.attr("aria-label", "What your clan will see").children(
      h.h2
        .class("mb-2 text-xs font-semibold text-muted-foreground")
        .children("What your clan will see"),
      h.div.class(boxClass, "flex flex-col gap-y-3").children(
        h.p
          .class(
            "text-big [overflow-wrap:anywhere]",
            title === "" ? "text-faint-foreground" : "text-mark",
          )
          .children(title === "" ? "Title" : title),
        isRight
          ? h.div
              .key("times")
              .class("flex flex-col gap-y-2")
              .children(
                CompetitionTimes(
                  h,
                  { startsAt: start, endsAt, status },
                  startsAt === undefined ? fromStart(now, endsAt) : now,
                ),
                h.p
                  .class("text-xs text-muted-foreground")
                  .children(
                    `${momentText(start, now !== null)} – ${momentText(endsAt, now !== null)}`,
                  ),
              )
          : Faint.key("no-times").children("No dates yet"),
        metrics.length > 0
          ? h.div.key("metrics").children(MetricList(h, metrics))
          : Faint.key("no-metrics").children("Nothing counts yet"),
        isLoading && Skeleton(h).key("loading").class("h-32"),
        first.length > 0 &&
          h.div
            .key("players")
            .class("flex flex-col gap-y-3 border-t border-line pt-4")
            .children(
              h.ol.class("flex flex-col gap-y-2").children(
                first.map((player) =>
                  h.li
                    .key(player.username)
                    .class("flex min-h-8.5 items-center gap-x-3")
                    .children(
                      status === "running" &&
                        h.span
                          .class(
                            "w-3 shrink-0 font-semibold text-mark tabular-nums",
                          )
                          .children(
                            player.rank === null ? "–" : `${player.rank}`,
                          ),
                      h.div.class("flex min-w-0 flex-1").children(
                        CompetitorName(h, player, {
                          in: "preview",
                          class: "max-w-full text-game",
                        }),
                      ),
                      status === "running" &&
                        metrics.length > 0 &&
                        h.span
                          .class(
                            "whitespace-nowrap text-muted-foreground tabular-nums",
                          )
                          .children(gainedText(player.gained ?? 0, metrics)),
                    ),
                ),
              ),
              total > first.length &&
                h.p
                  .class("text-muted-foreground")
                  .children(`and ${formatNumber(total - first.length)} more`),
            ),
      ),
    );
  },
});
