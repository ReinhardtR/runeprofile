import { Array, Clock, Context, Effect, Layer, Option } from "effect";

import type { AccountId } from "@runeprofile/domain/account";
import { highestKillCountsOf } from "@runeprofile/domain/boss-progress";
import { nameKey } from "@runeprofile/domain/clan-roster";
import {
  beginWith,
  isFinal,
  stageAt,
  totalsOfProfile,
} from "@runeprofile/domain/competitions";
import { knownSkillsOf } from "@runeprofile/domain/player-state";

import * as Transactions from "../platform/transactions.ts";
import * as CompetitionClockSql from "./competition-clock-sql.ts";
import type { Member, OpenCompetition } from "./competition-clock-sql.ts";
import * as CompetitionPlayers from "./competition-players.ts";
import * as StandingsSql from "./standings-sql.ts";

/** So the plugins can go first: they sync in the first minute. */
const FIRST_CHECK_AFTER = 2 * 60_000;
const DAY = 24 * 60 * 60_000;

/** Starts competitions, ends them, and says when to ask the hiscores. */
export class CompetitionClock extends Context.Service<
  CompetitionClock,
  {
    /** Each minute. Does nothing twice, also when two run at once. */
    readonly advance: Effect.Effect<void>;
    /** For one that starts right away. */
    readonly advanceOne: (id: number) => Effect.Effect<void>;
    /**
     * When the competitions of a player start and end in the next 24 hours, in
     * milliseconds. Their plugin syncs then.
     */
    readonly syncTimesOf: (
      id: AccountId,
    ) => Effect.Effect<ReadonlyArray<number>>;
  }
>()("runeprofile/CompetitionClock") {
  static readonly layer = Layer.effect(
    CompetitionClock,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* CompetitionClockSql.make;
      const standingsQueries = yield* StandingsSql.make;
      const competitionPlayers = yield* CompetitionPlayers.make;

      /**
       * Who is in the clan now. Not who has a profile and doesn't share it, or
       * is banned: nobody may notice that.
       */
      const findPlayers = Effect.fnUntraced(function* ({
        clanName,
        roster,
      }: OpenCompetition) {
        const members = yield* queries.findMembers(clanName);
        if (roster === null) {
          return members.map((member) => ({ name: member.username, member }));
        }
        // Who has the name goes before who waits for it.
        const byKey = new Map<string, Member>([
          ...members.flatMap((member) =>
            member.pendingUsername === null
              ? []
              : [[nameKey(member.pendingUsername), member] as const],
          ),
          ...members.map(
            (member) => [nameKey(member.username), member] as const,
          ),
        ]);
        const names = roster.members.map(({ name }) => name);
        const taken = yield* competitionPlayers.takenAmong(
          names.map(nameKey).filter((key) => !byKey.has(key)),
        );
        return names.flatMap((name) => {
          const member = byKey.get(nameKey(name)) ?? null;
          return member === null && taken.has(nameKey(name))
            ? []
            : [{ name, member }];
        });
      });

      const addPlayers = Effect.fnUntraced(function* (
        competition: OpenCompetition,
        countsFrom: number,
      ) {
        const { id, metrics } = competition;
        const there = yield* queries.findKeys(id);
        const keys = new Set(there.map(({ nameKey }) => nameKey));
        const accountIds = new Set(
          there.flatMap(({ accountId }) => accountId ?? []),
        );
        const players = Array.dedupeWith(
          yield* findPlayers(competition),
          (a, b) => a.member !== null && a.member === b.member,
        ).filter(
          ({ name, member }) =>
            !keys.has(nameKey(name)) &&
            (member === null || !accountIds.has(member.id)),
        );
        if (players.length === 0) return;
        yield* standingsQueries.add(
          players.map(({ name, member }) => {
            const standing = beginWith(
              countsFrom,
              metrics,
              member && {
                at: member.knownAt,
                isSync: member.isSync,
                totals: totalsOfProfile(metrics, {
                  skills: knownSkillsOf(member.xp),
                  killCounts: highestKillCountsOf(member.bosses),
                }),
              },
            );
            return {
              ...standing,
              competitionId: id,
              nameKey: nameKey(name),
              username: name,
              accountId: member?.id ?? null,
              nextCheckAt:
                standing.startSource === "plugin"
                  ? null
                  : countsFrom + FIRST_CHECK_AFTER,
            };
          }),
        );
      });

      const settleIfFinal = Effect.fnUntraced(function* (
        { id, endsAt }: OpenCompetition,
        now: number,
      ) {
        const players = yield* competitionPlayers.visible(id);
        if (isFinal(players, { endsAt, now }))
          yield* queries.settle({ id, now });
      });

      const advanceLocked = Effect.fnUntraced(function* (id: number) {
        const locked = yield* queries.lock(id);
        if (Option.isNone(locked)) return;
        const competition = locked.value;
        const { stage: before, startsAt, endsAt, roster } = competition;
        const now = yield* Clock.currentTimeMillis;
        const stage = stageAt(now, competition);
        if (stage === "planned") return;

        const rosterAt = roster?.takenAt ?? null;
        if (before === "planned") {
          yield* addPlayers(competition, startsAt);
          yield* queries.saveStage({ id, stage: "running", rosterAt });
          return;
        }
        if (rosterAt !== competition.rosterAt && now < endsAt) {
          yield* addPlayers(competition, now);
        }
        if (stage !== before && stage !== "running") {
          yield* queries.planChecks({ id, stage, now, endsAt });
        }
        if (stage !== before || rosterAt !== competition.rosterAt) {
          yield* queries.saveStage({ id, stage, rosterAt });
        }
        if (stage === "ended") yield* settleIfFinal(competition, now);
      });

      const advanceOne = Effect.fn("CompetitionClock.advanceOne")(
        (id: number) => transaction(advanceLocked(id)),
      );

      const advance = Effect.gen(function* () {
        const due = yield* queries.findDue(yield* Clock.currentTimeMillis);
        yield* Effect.forEach(
          due,
          ({ id }) =>
            // The others go on, and this one has another turn in a minute.
            Effect.ignoreCause(advanceOne(id), {
              log: "Error",
              message: "Moving a competition on failed",
            }),
          { discard: true },
        );
      }).pipe(Effect.withSpan("CompetitionClock.advance"));

      const syncTimesOf = Effect.fn("CompetitionClock.syncTimesOf")(function* (
        accountId: AccountId,
      ) {
        const now = yield* Clock.currentTimeMillis;
        const times = yield* queries.findTimes({ accountId, now });
        return [
          ...new Set(
            times.flatMap(({ startsAt, endsAt }) => [startsAt, endsAt]),
          ),
        ]
          .filter((time) => time > now && time <= now + DAY)
          .sort((a, b) => a - b);
      });

      return CompetitionClock.of({ advance, advanceOne, syncTimesOf });
    }),
  );
}
