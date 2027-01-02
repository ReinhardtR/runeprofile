import { Array, Cause, Clock, Context, Effect, Layer, Option } from "effect";

import { highestKillCountsOf } from "@runeprofile/domain/boss-progress";
import { nameKey } from "@runeprofile/domain/clan-roster";
import {
  beginWith,
  isFinal,
  stageAt,
  totalsOfProfile,
} from "@runeprofile/domain/competitions";
import { knownSkillsOf } from "@runeprofile/domain/player-state";

import * as ChecksPerMinute from "../hiscores/checks-per-minute.ts";
import * as Transactions from "../platform/transactions.ts";
import * as CompetitionClockSql from "./competition-clock-sql.ts";
import type { Member, OpenCompetition } from "./competition-clock-sql.ts";
import * as CompetitionPlayers from "./competition-players.ts";
import * as StandingsSql from "./standings-sql.ts";

const MINUTE = 60_000;
/** So the plugins can go first: they sync in the first minute. */
const FIRST_CHECK_AFTER = 2 * MINUTE;
/** How long one that can't start waits before it tries again. */
const POSTPONED_FOR = 60 * MINUTE;
/** After this, someone's turn with the hiscores didn't just take a while. */
const OVERDUE_AFTER = 120 * MINUTE;

/** Of the hiscores. Unknown when we can't read it. */
type Checks = "on" | "off" | "unknown";

/**
 * Starts competitions, ends them, and says when to ask the hiscores.
 *
 * Without the checks on those, a made up sync would win. So while they are off
 * nothing starts: what should have is put off. What was running goes on by what
 * the plugins send, and has no final results until everyone is checked.
 */
export class CompetitionClock extends Context.Service<
  CompetitionClock,
  {
    /** Each minute. Does nothing twice, also when two run at once. */
    readonly advance: Effect.Effect<void>;
    /** For one that starts right away. */
    readonly advanceOne: (id: number) => Effect.Effect<void>;
    /** Whether nothing can start now. */
    readonly isPaused: Effect.Effect<boolean>;
  }
>()("runeprofile/CompetitionClock") {
  static readonly layer = Layer.effect(
    CompetitionClock,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* CompetitionClockSql.make;
      const standingsQueries = yield* StandingsSql.make;
      const competitionPlayers = yield* CompetitionPlayers.make;
      const checksPerMinute = yield* ChecksPerMinute.make;

      const findChecks = checksPerMinute.pipe(
        Effect.map((found): Checks => (Option.isSome(found) ? "on" : "off")),
        Effect.catch((error) =>
          Effect.as(
            Effect.logError("Reading from KV failed", Cause.fail(error)),
            "unknown" as const,
          ),
        ),
      );

      /**
       * Who is in the clan now. Not who has a profile and doesn't share it, or
       * is banned: nobody may notice that.
       */
      const findPlayers = Effect.fnUntraced(function* ({
        clanId,
        clanName,
        roster,
      }: OpenCompetition) {
        const members = yield* queries.findMembers({ clanId, clanName });
        if (roster === null) {
          return members
            .filter(({ hasNewName }) => hasNewName)
            .map((member) => ({ name: member.username, member }));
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
          names.filter((name) => !byKey.has(nameKey(name))),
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
              // Who has something good to start with waits for the others.
              nextCheckAt:
                countsFrom +
                FIRST_CHECK_AFTER +
                (standing.startSource === "plugin" ? MINUTE : 0),
            };
          }),
        );
      });

      const settleIfFinal = Effect.fnUntraced(function* (
        { id, endsAt }: OpenCompetition,
        now: number,
      ) {
        const players = yield* competitionPlayers.visible(id);
        if (!isFinal(players, { endsAt, now })) return;
        const overdue = yield* queries.findOverdue({
          id,
          before: now - OVERDUE_AFTER,
        });
        const keys = new Set(overdue.map(({ nameKey }) => nameKey));
        if (players.some(({ nameKey }) => keys.has(nameKey))) return;
        yield* queries.settle({ id, now });
      });

      /** As long as it was, and on the same minute of an hour. */
      const postpone = (
        { id, startsAt, endsAt }: OpenCompetition,
        now: number,
      ) => {
        const times = Math.floor((now - startsAt) / POSTPONED_FOR) + 1;
        const later = times * POSTPONED_FOR;
        return queries.moveTimes({
          id,
          startsAt: startsAt + later,
          endsAt: endsAt + later,
        });
      };

      const advanceLocked = Effect.fnUntraced(function* (
        id: number,
        checks: Checks,
      ) {
        const locked = yield* queries.lock(id);
        if (Option.isNone(locked)) return;
        const competition = locked.value;
        const {
          stage: before,
          metrics,
          startsAt,
          endsAt,
          roster,
          hasName,
        } = competition;
        const now = yield* Clock.currentTimeMillis;
        const stage = stageAt(now, competition);
        if (stage === "planned") return;

        const rosterAt = roster?.takenAt ?? null;
        if (before === "planned") {
          if (checks === "off" || !hasName) {
            return yield* postpone(competition, now);
          }
          if (checks === "unknown") return;
          yield* addPlayers(competition, startsAt);
          yield* queries.saveStage({ id, stage: "running", rosterAt });
          return;
        }
        const isNewRoster =
          roster !== null && rosterAt !== competition.rosterAt;
        if (isNewRoster && now < endsAt && hasName) {
          yield* addPlayers(competition, now);
        }
        if (stage !== before && stage !== "running") {
          yield* queries.planChecks({ id, stage, now, endsAt, metrics });
        }
        if (stage !== before || rosterAt !== competition.rosterAt) {
          yield* queries.saveStage({ id, stage, rosterAt });
        }
        if (stage === "ended") yield* settleIfFinal(competition, now);
      });

      const advanceOne = Effect.fn("CompetitionClock.advanceOne")(
        (id: number) =>
          Effect.flatMap(findChecks, (checks) =>
            transaction(advanceLocked(id, checks)),
          ),
      );

      const advance = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        const due = yield* queries.findDue(now);
        if (due.length === 0) return;
        const checks = yield* findChecks;
        // Without the checks, hardly anything makes old results final. So those
        // have one turn an hour, each in a minute of its own.
        const hasTurn = (id: number) =>
          (Math.floor(now / MINUTE) + id) % 60 === 0;
        yield* Effect.forEach(
          due.filter(
            ({ id, isLongOver }) =>
              checks !== "off" || !isLongOver || hasTurn(id),
          ),
          ({ id }) =>
            // The others go on, and this one has another turn in a minute.
            Effect.ignoreCause(transaction(advanceLocked(id, checks)), {
              log: "Error",
              message: "Moving a competition on failed",
            }),
          { discard: true },
        );
      }).pipe(Effect.withSpan("CompetitionClock.advance"));

      const isPaused = Effect.map(findChecks, (checks) => checks === "off");

      return CompetitionClock.of({ advance, advanceOne, isPaused });
    }),
  );
}
