import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  CompetitionPage,
  type CompetitionStatus,
  type Competitor,
} from "@runeprofile/contract/site/competitions";
import { Face } from "@runeprofile/ui/face";
import { UserIcon } from "@runeprofile/ui/icons";
import { formatAmount, formatNumber } from "@runeprofile/ui/numbers";

import { nowIfKnown } from "../browser/now.ts";
import { ClockIcon } from "../components/icons.ts";
import { pictureOf } from "../components/player-picture.ts";
import { PlayerScene, PlayerSceneLoader } from "../scene/player-scene.ts";
import { PreloadPlayer } from "../scene/preload-player.ts";
import {
  StageLight,
  stageCellClass,
  stageCellContentClass,
  stageClass,
  stagePickClass,
  stageTextClass,
} from "../scene/stage-box.ts";
import { savedFlag } from "../settings/flags.ts";
import { CompetitionTimes } from "./competition-times.ts";
import { CompetitorName } from "./competitor-name.ts";
import { MetricList } from "./metric-list.ts";
import { gainedText, ordinal, unitOf } from "./metrics.ts";
import { momentText, statusNow } from "./times.ts";

const MOST = 4;

const Message = UiSchema.TaggedEnum({
  Picked: { username: Schema.String },
  Approached: { username: Schema.String },
  LoadedAnimation: { isAnimating: Schema.Boolean },
});
type H = Html.H<typeof Message.Type>;

const Total = (h: H, label: string, value: string) =>
  h.div
    .key(label)
    .children(
      h.dt.class("text-xs text-muted-foreground").children(label),
      h.dd.class("mt-0.5 text-big text-number tabular-nums").children(value),
    );

const Info = (h: H, competition: CompetitionPage, now: number | null) => {
  const { title, metrics, total, totalGained } = competition;
  return h.div
    .key("info")
    .class("flex flex-col gap-y-3")
    .children(
      h.h1
        .class("text-page text-mark [overflow-wrap:anywhere]")
        .children(title),
      CompetitionTimes(h, competition, now),
      MetricList(h, metrics),
      h.dl
        .class("flex flex-wrap gap-x-8 gap-y-3")
        .children(
          Total(h, `Total ${unitOf(metrics)}`, formatAmount(totalGained)),
          Total(h, "Players", formatNumber(total)),
        ),
    );
};

/** Alone, and with who has the same. */
const FIRST: Record<CompetitionStatus, readonly [string, string]> = {
  planned: ["In the lead", "Shares the lead"],
  running: ["In the lead", "Shares the lead"],
  provisional: ["First so far", "Shares first place so far"],
  final: ["Winner", "One of the winners"],
};

const Cell = (
  h: H,
  options: {
    readonly competitor: Competitor;
    readonly metrics: ReadonlyArray<string>;
    readonly isPicked: boolean;
  },
) => {
  const { competitor, metrics, isPicked } = options;
  const { username, profile, rank, gained } = competitor;
  const place = ordinal(rank ?? 1);
  const cell = h.li.key(username);
  return (
    profile
      ? cell
          .on("pointerenter", Message.Approached({ username }))
          .on("focusin", Message.Approached({ username }))
      : cell
  )
    .class(stageCellClass, "basis-1/2 @4xl:basis-0")
    .children(
      h.button
        .attrs({
          type: "button",
          "aria-label": `Show ${username}, ${place}`,
          "aria-pressed": `${isPicked}`,
        })
        .on("click", Message.Picked({ username }))
        .class(stagePickClass),
      h.div.class(stageCellContentClass).children(
        h.div
          .class("flex min-h-8.5 items-center gap-x-2.5")
          .children(
            profile &&
              Face(h, { username, picture: pictureOf(username, "face") }),
            h.div
              .class("min-w-0")
              .children(
                h.p.class("text-xs text-muted-foreground").children(place),
                h.p
                  .class(stageTextClass, "-my-px truncate py-px")
                  .children(gainedText(gained ?? 0, metrics)),
              ),
          ),
        h.div.class("flex min-w-0").children(
          CompetitorName(h, competitor, {
            in: "cell",
            class: "max-w-full text-game",
            hasFace: false,
          }),
        ),
      ),
    );
};

/** The top of a competition: what it is about, and who does best in it. */
export const CompetitionHero = Html.component({
  name: "CompetitionHero",
  props: Schema.Struct({ competition: CompetitionPage }),
  model: Schema.Struct({
    /** Null for whoever is first. */
    picked: Schema.NullOr(Schema.String),
    isAnimating: Schema.Boolean,
  }),
  message: Message,
  reads: { now: nowIfKnown },
  restore: false,
}).make({
  init: () => ({ picked: null, isAnimating: true }),
  update: {
    Picked: ($, { username }) => $.evolve({ picked: username }),
    Approached: ($, { username }) => $.run(PreloadPlayer.make({ username })),
    LoadedAnimation: ($, { isAnimating }) => $.evolve({ isAnimating }),
  },
  subscriptions: () => [
    savedFlag("character-animation", (isAnimating) =>
      Message.LoadedAnimation({ isAnimating }),
    ),
  ],
  view: (h, { picked, isAnimating }) => {
    const { competition } = h.props;
    const { now = null } = h.reads;
    const { metrics, endsAt } = competition;
    const leaders = competition.players
      .filter(({ rank }) => rank !== null)
      .slice(0, MOST);
    const current =
      leaders.find(({ username }) => username === picked) ?? leaders[0];
    const status =
      now === null ? competition.status : statusNow(competition, now);
    const isOver = status === "provisional" || status === "final";
    const until = `${isOver ? "Ended" : "Until"} ${momentText(endsAt, now !== null)}`;

    if (!current) {
      return h.section.class("rounded-box border bg-card p-6").children(
        Info(h, competition, now),
        // Below it says so when nobody takes part.
        competition.total > 0 &&
          h.p
            .key("nobody")
            .class("mt-4 text-muted-foreground")
            .children(
              isOver
                ? "Nobody gained anything."
                : "Nobody gained anything yet.",
            ),
      );
    }
    const { username, profile, rank, gained } = current;
    const isShared = leaders.some(
      (other) => other !== current && other.rank === 1,
    );
    return h.section.class(stageClass).children(
      StageLight(h),
      h.div
        .class(
          "relative z-10 p-6 pb-0 @4xl:absolute @4xl:top-0 @4xl:left-0 @4xl:max-w-[38%] @4xl:pb-6",
        )
        .children(Info(h, competition, now)),
      h.div.class("relative h-[340px] @4xl:h-[460px]").children(
        h.div
          .key(profile ? "scene" : "nobody")
          .class("absolute inset-0")
          .children(
            profile
              ? [
                  PlayerScene(h, {
                    username,
                    backdrop: profile.perks?.backdrop,
                    isAnimating,
                    framing: "wide",
                  }),
                  PlayerSceneLoader(h),
                ]
              : h.div
                  .class(
                    "flex size-full flex-col items-center justify-center gap-y-2 text-faint-foreground",
                  )
                  .children(
                    UserIcon(h).class("size-16"),
                    h.p.children("No RuneProfile yet"),
                  ),
          ),
        h.div
          .key("story")
          .class("absolute bottom-6 left-6 max-w-[55%] @4xl:max-w-[290px]")
          .children(
            h.p
              .class("text-xs font-semibold text-muted-foreground")
              .children(
                rank === 1
                  ? FIRST[status][isShared ? 1 : 0]
                  : ordinal(rank ?? 1),
              ),
            h.div.class("mt-1 flex").children(
              CompetitorName(h, current, {
                in: "stage",
                class: "max-w-full text-game-xl",
                hasFace: false,
              }),
            ),
            h.p
              .class(stageTextClass, "mt-3")
              .children(gainedText(gained ?? 0, metrics)),
          ),
        h.p
          .key("clock")
          .class(
            "absolute right-2.5 bottom-2.5 flex items-center gap-x-1.5 rounded-control bg-card/80 px-2 py-1 text-xs text-muted-foreground",
          )
          .children(
            ClockIcon(h).class("size-3.5"),
            h.time.attr("datetime", endsAt).children(until),
          ),
      ),
      h.ul
        .attr("aria-label", "The first places")
        .class("relative flex flex-wrap border-t")
        .children(
          leaders.map((competitor) =>
            Cell(h, {
              competitor,
              metrics,
              isPicked: competitor === current,
            }),
          ),
        ),
    );
  },
});
