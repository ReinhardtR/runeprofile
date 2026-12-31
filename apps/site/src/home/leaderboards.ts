import collectionLogIcon from "#assets/icons/collection-log.png";
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  type FrontpageEvent,
  isFrontpageEventLive,
} from "@runeprofile/runescape/frontpage-event";

import { itemAtlasQuery } from "../api/item-atlas.ts";
import { clock } from "../browser/clock.ts";
import { LockIcon } from "../components/icons.ts";
import { type TipParts, Tips } from "../components/tips.ts";
import { tryAgainFor } from "../components/try-again.ts";
import { formatRelativeTime } from "../format/dates.ts";
import { PlayerPortrait } from "../scene/player-portrait.ts";
import {
  type Board,
  type Entry,
  EntryItems,
  EntryLink,
  ObtainedBar,
  Score,
  Username,
  boardOf,
} from "./leaderboard-entry.ts";
import { GetEventLeaderboards } from "./queries.ts";

/** The first in the middle. The ones next to it turn towards it. */
const PODIUM = [
  { rank: 2, color: "#C0C0C0", yaw: 2.8, height: "h-36" },
  { rank: 1, color: "#FFD700", yaw: 3.14, height: "h-44" },
  { rank: 3, color: "#CD7F32", yaw: 3.48, height: "h-32" },
];
type Spot = (typeof PODIUM)[number];

/** Of the bars in the other places, about as long as a name. */
const BAR_WIDTHS = [46, 34, 52, 40, 30, 48, 38];

/** In place of a name or a score. */
const Bar = <M>(h: Html.H<M>, isLoading: boolean) =>
  h.div.class("rounded-full bg-white/[0.07]", isLoading && "animate-pulse");

interface Place {
  readonly id: string;
  readonly rank: number;
  readonly entry: Entry | undefined;
}

/** Without a player it holds the place with a black figure. */
const Frame = <M>(h: Html.H<M>, spot: Spot, username: string | null) => {
  const { color, yaw, height } = spot;
  return h.div
    .class(
      "relative w-full overflow-hidden rounded-xl border-2 bg-gradient-to-b",
      height,
      username
        ? "from-[#2a1342] to-background/90 transition-transform group-hover:-translate-y-0.5"
        : "from-[#2a1342]/60 to-background/50",
    )
    .style(
      username
        ? {
            borderColor: `${color}99`,
            boxShadow: `0 0 18px -6px ${color}`,
          }
        : { borderColor: `${color}4d` },
    )
    .children(
      h.div.class("pointer-events-none absolute inset-x-0 top-0 h-2/3").style({
        background: `radial-gradient(closest-side, ${color}${username ? "33" : "2a"}, transparent)`,
      }),
      h.div
        .class("absolute inset-0", !username && "opacity-60 brightness-0")
        .children(
          PlayerPortrait(h, { username, yaw, cropTop: 0.5, headroomTop: 0.1 }),
        ),
    );
};

const RankBadge = <M>(h: Html.H<M>, { rank, color }: Spot) =>
  h.span
    .class(
      "z-10 -mt-4 flex size-8 items-center justify-center rounded-full border-2 bg-background font-runescape text-lg font-bold solid-text-shadow",
    )
    .style({ borderColor: color, color })
    .children(`${rank}`);

const PodiumSpot = <M>(
  h: Html.H<M>,
  tips: TipParts,
  options: {
    readonly spot: Spot;
    readonly place: Place | undefined;
    readonly board: Board;
    readonly isLoading: boolean;
  },
) => {
  const { spot, place, board, isLoading } = options;
  const { rank, color } = spot;
  const entry = place?.entry;
  return h.div
    .key(entry?.username ?? `spot-${rank}`)
    .class("flex min-w-0 flex-col")
    .children(
      place && entry
        ? EntryLink(h, tips, { id: place.id, entry })
            .class(
              "group flex min-w-0 flex-col items-center duration-700 animate-in fade-in",
            )
            .children(
              Frame(h, spot, entry.username),
              RankBadge(h, spot),
              h.span
                .class("contents")
                .style({ color })
                .children(
                  Username(h, {
                    entry,
                    class: "mt-1 text-lg group-hover:underline",
                  }),
                ),
              Score(h, { board, entry }),
            )
        : h.div
            .class("flex min-w-0 flex-col items-center")
            .children(
              Frame(h, spot, null),
              RankBadge(h, spot),
              Bar(h, isLoading).class("mt-2 h-4 w-20"),
              Bar(h, isLoading).class("mt-1.5 h-3 w-10"),
            ),
    );
};

const Row = <M>(
  h: Html.H<M>,
  tips: TipParts,
  options: {
    readonly place: Place;
    readonly barWidth: number;
    readonly board: Board;
    readonly isLoading: boolean;
  },
) => {
  const { board, barWidth, place, isLoading } = options;
  const { id, rank, entry } = place;
  const row =
    "flex min-h-12 flex-row items-center gap-x-3 rounded-lg px-4 py-2";
  const number = "w-7 shrink-0 font-runescape text-xl font-bold";
  if (!entry) {
    return h.div
      .key(id)
      .class(row, "bg-background/45")
      .children(
        h.span.class(number, "text-muted-foreground/60").children(`${rank}.`),
        Bar(h, isLoading)
          .class("h-4")
          .style({ width: `${barWidth}%` }),
        Bar(h, isLoading).class("ml-auto h-1.5 w-28"),
      );
  }
  return EntryLink(h, tips, { id, entry })
    .key(entry.username)
    .class(
      row,
      "bg-background/80 shadow transition-colors duration-700 animate-in fade-in hover:bg-background",
    )
    .children(
      h.span.class(number).children(`${rank}.`),
      Username(h, { entry, class: "text-2xl" }),
      h.div
        .class("ml-auto flex w-28 shrink-0 flex-col items-end gap-y-1")
        .children(
          Score(h, { board, entry }),
          board.name === "clog" && ObtainedBar(h, { board, entry }),
        ),
    );
};

/** Over the rows, on a fade so it reads well. */
const Notice = <M>(
  h: Html.H<M>,
  options: {
    readonly isLocked?: boolean;
    readonly title: string;
    readonly text: string;
  },
) =>
  h.div
    .class(
      "absolute inset-0 flex flex-col items-center justify-center gap-y-3 bg-gradient-to-b from-transparent via-background/60 to-transparent px-6 text-center",
    )
    .children(
      options.isLocked &&
        h.div
          .class(
            "flex size-14 items-center justify-center rounded-full border border-primary bg-black/75 shadow",
          )
          .children(LockIcon(h).class("size-6 text-primary")),
      h.p
        .class("text-xl font-bold text-secondary-foreground solid-text-shadow")
        .children(options.title),
      h.p
        .class("max-w-xs text-sm text-osrs-light-gray drop-shadow-solid-sm")
        .children(options.text),
    );

const LockedNotice = <M>(h: Html.H<M>, event: FrontpageEvent, board: Board) =>
  Notice(h, {
    isLocked: true,
    title: `Unlocks when ${event.name} launches`,
    text:
      board.name === "clog"
        ? "The race to collect every purple."
        : "Who will pull the most purples?",
  });

const TryAgain = tryAgainFor(GetEventLeaderboards);

const BoardNames = Schema.Literals(["purples", "clog"]);
const Message = UiSchema.TaggedEnum({
  Picked: { board: BoardNames },
  Ticked: { now: Schema.Finite },
});

const Tab = (
  h: Html.H<typeof Message.Type>,
  options: { readonly board: Board["name"]; readonly isActive: boolean },
) =>
  h.button
    .attr("type", "button")
    .on("click", Message.Picked({ board: options.board }))
    .class(
      "flex h-9 cursor-pointer items-center justify-center gap-x-2 rounded-lg text-sm font-semibold transition-colors",
      options.isActive
        ? "bg-background text-primary shadow"
        : "text-muted-foreground hover:text-foreground",
    );

/** The two races of an event. Every place is there until someone takes it. */
export const Leaderboards = Html.component({
  name: "Leaderboards",
  props: Schema.Struct({
    event: Schema.Struct({
      name: Schema.String,
      clogItemIds: Schema.mutable(Schema.Array(Schema.Finite)),
      purpleItemIds: Schema.mutable(Schema.Array(Schema.Finite)),
      launchesAt: Schema.NullOr(Schema.String),
    }),
  }),
  model: Schema.Struct({
    board: BoardNames,
    // Null until the browser takes over, since the server's clock is another.
    now: Schema.NullOr(Schema.Finite),
  }),
  message: Message,
  queries: {
    leaderboards: { query: GetEventLeaderboards, args: () => ({}) },
    atlas: itemAtlasQuery,
  },
  restore: false,
}).make({
  init: () => ({ board: "purples", now: null }),
  update: {
    Picked: ($, { board }) => $.evolve({ board }),
    Ticked: ($, { now }) => $.evolve({ now }),
  },
  subscriptions: () => [clock("30 seconds", (now) => Message.Ticked({ now }))],
  view: (h, { board: name, now }) => {
    const { event } = h.props;
    const { atlas, leaderboards } = h.queries;
    const isLive = isFrontpageEventLive(event);
    const board = boardOf(event, name);
    const isLoading = isLive && leaderboards.waiting;
    const loaded = isLive
      ? Option.getOrUndefined(AsyncResult.value(leaderboards))
      : undefined;
    const places = Array.makeBy(
      PODIUM.length + BAR_WIDTHS.length,
      (index): Place => ({
        id: h.id(name, `${index}`),
        rank: index + 1,
        entry: loaded?.[name][index],
      }),
    );

    return Tips(h, {
      props: { delay: 150, side: "left" },
      view: (tips) => {
        const shown = places.find(({ id }) => id === tips.shownId)?.entry;
        return h.div
          .class(
            "flex h-full flex-col gap-y-2 rounded-2xl bg-background/80 p-2 backdrop-blur-sm lg:absolute lg:inset-0",
          )
          .children(
            h.p
              .class(
                "pt-1 text-center text-lg font-bold text-secondary-foreground solid-text-shadow",
              )
              .children(`${event.name} Leaderboards`),
            h.div
              .class("grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1")
              .children(
                Tab(h, {
                  board: "purples",
                  isActive: name === "purples",
                }).children(
                  h.span.class(
                    "size-3 rounded-full bg-[#A855F7] shadow-[0_0_8px_#A855F7]",
                  ),
                  "Purples",
                ),
                Tab(h, { board: "clog", isActive: name === "clog" }).children(
                  h.img
                    .attrs({ src: collectionLogIcon, alt: "" })
                    .class("size-5"),
                  "Collection Log",
                ),
              ),
            h.div
              .key(name)
              .class("flex min-h-0 flex-1 flex-col gap-y-2")
              .children(
                h.div
                  .class(
                    "grid shrink-0 grid-cols-3 items-end gap-x-2 px-1 pt-2",
                  )
                  .children(
                    PODIUM.map((spot) =>
                      PodiumSpot(h, tips, {
                        spot,
                        place: places[spot.rank - 1],
                        board,
                        isLoading,
                      }),
                    ),
                  ),
                h.div.class("relative min-h-0 flex-1 overflow-hidden").children(
                  h.div
                    .class("flex flex-col gap-y-1")
                    .children(
                      Array.zip(places.slice(PODIUM.length), BAR_WIDTHS).map(
                        ([place, barWidth]) =>
                          Row(h, tips, { place, barWidth, board, isLoading }),
                      ),
                    ),
                  !isLive && LockedNotice(h, event, board),
                  isLive &&
                    !loaded &&
                    AsyncResult.isFailure(leaderboards) &&
                    Notice(h, {
                      title: "Couldn't load the leaderboards",
                      text: "The race itself goes on.",
                    }).children(
                      TryAgain(h, {
                        props: { isAsking: leaderboards.waiting },
                      }),
                    ),
                  loaded?.[name].length === 0 &&
                    Notice(h, {
                      title: "Nobody's on the board yet",
                      text: `The first ${event.name} drops will take these spots.`,
                    }),
                ),
              ),
            loaded?.updatedAt &&
              h.p
                .class("pt-1 text-center text-xs text-muted-foreground")
                .children(
                  now === null
                    ? "\u00a0"
                    : `Updated ${formatRelativeTime(loaded.updatedAt)} · refreshes every hour`,
                ),
            tips.positioner(h.div).children(
              shown &&
                tips
                  .popup(h.div)
                  .class("p-3")
                  .children(EntryItems(h, { board, entry: shown, atlas })),
            ),
          );
      },
    });
  },
});
