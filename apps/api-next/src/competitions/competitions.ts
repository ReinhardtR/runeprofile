import {
  Array,
  Clock,
  Context,
  DateTime,
  Effect,
  Layer,
  Number,
  Option,
  Order,
  Struct,
} from "effect";

import type {
  ClanCompetitions,
  CompetitionPage,
  CompetitionStatus,
  Competitor,
  ListedCompetition,
} from "@runeprofile/contract/site/competitions";
import {
  CompetitionNotFound,
  type InvalidCursor,
} from "@runeprofile/contract/site/errors";
import {
  byPlace,
  gainedIn,
  gainsOf,
  namesOfMetrics,
  rankPlayers,
} from "@runeprofile/domain/competitions";

import { CompetitionCursor, RankingCursor } from "../paging/cursor.ts";
import { type PageQuery, readPage } from "../paging/page.ts";
import type { CompetitionPlayer } from "./competition-players-sql.ts";
import * as CompetitionPlayers from "./competition-players.ts";
import * as CompetitionsSql from "./competitions-sql.ts";
import type { SavedCompetition } from "./competitions-sql.ts";

const LEADERS = 3;

/** Nearer than this to the start is the start. */
const CLOSE_ENOUGH = 60 * 60_000;

const formatMillis = (millis: number) =>
  DateTime.formatIso(DateTime.makeUnsafe(millis));

const statusAt = (
  { startsAt, endsAt, settledAt }: SavedCompetition,
  now: number,
): CompetitionStatus => {
  if (now < startsAt) return "planned";
  if (now < endsAt) return "running";
  return settledAt === null ? "provisional" : "final";
};

export const toCompetition = (competition: SavedCompetition, now: number) => ({
  id: competition.id,
  title: competition.title,
  metrics: namesOfMetrics(competition.metrics),
  startsAt: formatMillis(competition.startsAt),
  endsAt: formatMillis(competition.endsAt),
  status: statusAt(competition, now),
});

const toCompetitor = (
  player: CompetitionPlayer,
  { startsAt, endsAt }: SavedCompetition,
): Omit<Competitor, "rank"> => {
  const { username, profile, startAt, startSource, confirmedAt } = player;
  const gains = gainsOf(player);
  const isCountedFromStart =
    startAt === null ||
    (startSource === "plugin" && player.countsFrom === startsAt) ||
    Math.abs(startAt - startsAt) < CLOSE_ENOUGH;
  return {
    username,
    profile: profile && {
      accountType: profile.accountType,
      perks: profile.perks,
    },
    gained: gainedIn(gains),
    gains,
    countedFrom: isCountedFromStart ? null : formatMillis(startAt),
    isConfirmed: confirmedAt !== null && confirmedAt >= endsAt,
  };
};

export class Competitions extends Context.Service<
  Competitions,
  {
    /** All that is open, and a part of what is over. */
    readonly list: (
      clan: string,
      page: PageQuery,
    ) => Effect.Effect<ClanCompetitions, InvalidCursor>;
    /** With a part of the ranking. */
    readonly get: (
      id: number,
      page: PageQuery,
    ) => Effect.Effect<CompetitionPage, CompetitionNotFound | InvalidCursor>;
  }
>()("runeprofile/Competitions") {
  static readonly layer = Layer.effect(
    Competitions,
    Effect.gen(function* () {
      const queries = yield* CompetitionsSql.make;
      const competitionPlayers = yield* CompetitionPlayers.make;

      /** With who is ahead in them. All are of one clan. */
      const withLeaders = Effect.fnUntraced(function* (
        competitions: ReadonlyArray<SavedCompetition>,
        now: number,
      ) {
        const players = Map.groupBy(
          (yield* competitionPlayers.visibleIn(
            competitions
              .filter(({ startsAt }) => startsAt <= now)
              .map(({ id }) => id),
          )).filter(({ isExcluded }) => !isExcluded),
          ({ competitionId }) => competitionId,
        );
        return competitions.map((competition): ListedCompetition => {
          const theirs = players.get(competition.id) ?? [];
          const ranked = rankPlayers(
            theirs.map((player) => toCompetitor(player, competition)),
          );
          return {
            ...toCompetition(competition, now),
            total: theirs.length,
            leaders: ranked
              .slice(0, LEADERS)
              .filter(({ rank }) => rank !== null)
              .map(Struct.pick(["username", "profile", "rank", "gained"])),
          };
        });
      });

      const list = Effect.fn("Competitions.list")(function* (
        clan: string,
        page: PageQuery,
      ) {
        const now = yield* Clock.currentTimeMillis;
        const open = yield* queries.findOpen({ clan, now });
        const { rows, ...cursors } = yield* readPage(page, {
          schema: CompetitionCursor,
          query: (request) => queries.findEnded({ clan, now, ...request }),
          cursorOf: ({ endsAt, id }) => ({ endsAt, id }),
        });
        const [stillOpen, ended] = Array.splitAt(
          yield* withLeaders([...open, ...rows], now),
          open.length,
        );
        return { open: stillOpen, ended, ...cursors };
      });

      const get = Effect.fn("Competitions.get")(function* (
        id: number,
        page: PageQuery,
      ) {
        const found = yield* queries.find(id);
        if (Option.isNone(found)) return yield* new CompetitionNotFound();
        const competition = found.value;
        const players = (yield* competitionPlayers.visible(id))
          .filter(({ isExcluded }) => !isExcluded)
          .map((player) => toCompetitor(player, competition));
        const ranked = rankPlayers(players);
        const isAfter = Order.isGreaterThan(byPlace);

        const { rows, ...cursors } = yield* readPage(page, {
          schema: RankingCursor,
          query: ({ cursor, direction, limit }) => {
            const inOrder =
              direction === "next" ? ranked : Array.reverse(ranked);
            const rest = cursor
              ? inOrder.filter((player) =>
                  direction === "next"
                    ? isAfter(player, cursor)
                    : isAfter(cursor, player),
                )
              : inOrder;
            return Effect.succeed(Array.take(rest, limit));
          },
          cursorOf: ({ gained, username }) => ({ gained, username }),
        });
        return {
          ...toCompetition(competition, yield* Clock.currentTimeMillis),
          clanName: competition.clanName,
          total: players.length,
          totalGained: Number.sumAll(players.map(({ gained }) => gained ?? 0)),
          unknown: players.filter(({ gained }) => gained === null).length,
          players: rows,
          ...cursors,
        };
      });

      return Competitions.of({ list, get });
    }),
  );
}
