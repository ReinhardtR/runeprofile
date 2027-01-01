import {
  Array,
  Clock,
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  Predicate,
  Result,
} from "effect";

import type { AccountId } from "@runeprofile/domain/account";
import { highestKillCountsOf } from "@runeprofile/domain/boss-progress";
import { nameKey } from "@runeprofile/domain/clan-roster";
import {
  BEHIND_FOR,
  type Standing,
  afterHiscores,
  afterSync,
  isEnding,
  totalsOfEntry,
  totalsOfProfile,
} from "@runeprofile/domain/competitions";
import { minutesAfterMiss } from "@runeprofile/domain/hiscore-checks";
import type { HiscoreEntry } from "@runeprofile/domain/hiscores";
import { knownSkillsOf } from "@runeprofile/domain/player-state";
import type { Numbers, Progress } from "@runeprofile/domain/progress";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import * as Transactions from "../platform/transactions.ts";
import * as StandingsSql from "./standings-sql.ts";
import type { ClaimedPlayer, OpenStanding, Player } from "./standings-sql.ts";

const MINUTE = Duration.toMillis("1 minute");
/** When it takes longer, whatever asked has stopped halfway. */
const CLAIMED_FOR = Duration.toMillis("15 minutes");
/** After no answer. That says nothing about the player. */
const DOWN_RETRY = Duration.toMillis("5 minutes");

interface SyncedPlayer {
  readonly id: AccountId;
  /** The name on their profile. */
  readonly username: string;
  readonly skills: Progress["skills"];
  /** By their name on the hiscores. */
  readonly killCounts: Numbers;
}

export type Answered =
  "competition" | "competition_someone_else" | "synced" | "not_found" | "down";

type Change = Partial<
  Standing &
    Pick<
      OpenStanding,
      "accountId" | "isLinkedByName" | "nextCheckAt" | "misses"
    >
>;

/** How the players of a competition are doing, while it's open. */
export class Standings extends Context.Service<
  Standings,
  {
    /** With the numbers that someone's plugin just sent. */
    readonly addSync: (player: SyncedPlayer) => Effect.Effect<void>;
    /** Whoever has to be looked up on the hiscores now, if anyone. */
    readonly claim: Effect.Effect<Option.Option<ClaimedPlayer>>;
    /** Why there is no use to ask about someone, if there isn't. */
    readonly findReasonToSkip: (
      claimed: ClaimedPlayer,
    ) => Effect.Effect<"no_name" | "name_contested" | "synced" | null>;
    /** With what the hiscores say, or why they say nothing. */
    readonly addAnswer: (
      claimed: ClaimedPlayer,
      answer: HiscoreEntry | "not_found" | "down",
    ) => Effect.Effect<Answered>;
  }
>()("runeprofile/Standings") {
  static readonly layer = Layer.effect(
    Standings,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* StandingsSql.make;

      const save = (row: OpenStanding, change: Change) =>
        queries.save({ ...row, ...change });

      /** Changes all of someone's open competitions. */
      const update = (
        player: Player,
        changeOf: (row: OpenStanding, now: number) => Change,
      ) =>
        transaction(
          Effect.gen(function* () {
            const rows = yield* queries.lockOpen(player);
            const now = yield* Clock.currentTimeMillis;
            yield* Effect.forEach(
              rows,
              (row) => save(row, changeOf(row, now)),
              { discard: true },
            );
          }),
        );

      const withSync = (
        row: OpenStanding,
        { skills, killCounts }: Pick<SyncedPlayer, "skills" | "killCounts">,
        at: number,
      ) =>
        afterSync(
          row,
          { at, totals: totalsOfProfile(row.metrics, { skills, killCounts }) },
          row.endsAt,
        );

      /**
       * Someone can be in a competition twice: as the account that changed
       * names, and by the new name from a later list. The first one counts. Who
       * didn't join later is someone else, whatever name a sync has.
       */
      const mergeTwins = Effect.fnUntraced(function* (
        rows: ReadonlyArray<OpenStanding>,
        id: AccountId,
        username: string,
      ) {
        const newKey = nameKey(username);
        const byCompetition = Array.groupBy(rows, ({ competitionId }) =>
          String(competitionId),
        );
        return yield* Effect.forEach(
          Object.values(byCompetition),
          Effect.fnUntraced(function* (twins) {
            const row =
              twins.find(({ accountId }) => accountId !== null) ?? twins[0];
            const others = twins.filter(
              ({ countsFrom }) => countsFrom > row.countsFrom,
            );
            yield* Effect.forEach(others, queries.remove, { discard: true });
            return {
              ...row,
              accountId: id,
              isLinkedByName: row.isLinkedByName || row.accountId === null,
              isExcluded: [row, ...others].some(({ isExcluded }) => isExcluded),
              newKey:
                row.nameKey === newKey || isPlaceholderUsername(username)
                  ? null
                  : newKey,
            };
          }),
        );
      });

      const addSync = Effect.fn("Standings.addSync")(function* (
        player: SyncedPlayer,
      ) {
        const at = yield* Clock.currentTimeMillis;
        const { id: accountId, username } = player;
        const who = { accountId, nameKey: nameKey(username) };
        const { isInOne } = yield* queries.isInOne(who);
        if (!isInOne) return;
        yield* transaction(
          Effect.gen(function* () {
            // Anyone can send any name. When it was only the name that a row was
            // theirs by, its numbers stay with that name.
            const [notTheirs, theirs] = Array.partition(
              yield* queries.lockOpen(who),
              (row) =>
                row.isLinkedByName && row.nameKey !== who.nameKey
                  ? Result.succeed(row)
                  : Result.fail(row),
            );
            yield* Effect.forEach(
              notTheirs,
              (row) => save(row, { accountId: null, isLinkedByName: false }),
              { discard: true },
            );
            const rows = yield* mergeTwins(theirs, accountId, username);
            yield* Effect.forEach(
              rows,
              Effect.fnUntraced(function* ({ newKey, ...row }) {
                yield* save(row, withSync(row, player, at));
                if (newKey !== null) {
                  yield* queries.rename({ ...row, newKey, username });
                }
              }),
              { discard: true },
            );
          }),
        );
      });

      /** With a sync that we saved but didn't count, if there is one. */
      const catchUp = Effect.fnUntraced(function* (claimed: ClaimedPlayer) {
        if (claimed.accountId === null) return;
        const profile = yield* queries.findProfile(claimed.accountId);
        if (Option.isNone(profile)) return;
        const { xp, bosses, syncedAt } = profile.value;
        if (syncedAt === null) return;
        const player = {
          skills: knownSkillsOf(xp),
          killCounts: highestKillCountsOf(bosses),
        };
        yield* update(claimed, (row) =>
          syncedAt > (row.totalsAt ?? 0) ? withSync(row, player, syncedAt) : {},
        );
      });

      const stopAsking = (claimed: ClaimedPlayer) =>
        update(claimed, () => ({ nextCheckAt: null }));

      const findReasonToSkip = Effect.fn("Standings.findReasonToSkip")(
        function* (claimed: ClaimedPlayer) {
          yield* catchUp(claimed);
          if (isPlaceholderUsername(claimed.username)) {
            yield* stopAsking(claimed);
            return "no_name" as const;
          }
          if (claimed.isNameContested) {
            yield* stopAsking(claimed);
            return "name_contested" as const;
          }
          const rows = yield* queries.lockOpen(claimed);
          return rows.some(({ nextCheckAt }) => nextCheckAt !== null)
            ? null
            : ("synced" as const);
        },
      );

      const retryIn = (claimed: ClaimedPlayer, millis: number) =>
        update(claimed, ({ nextCheckAt }, now) =>
          nextCheckAt === null ? {} : { nextCheckAt: now + millis },
        );

      const addMiss = (claimed: ClaimedPlayer) =>
        update(claimed, ({ nextCheckAt, misses: before }, now) => {
          if (nextCheckAt === null) return {};
          const misses = before + 1;
          const minutes = minutesAfterMiss(misses);
          return {
            misses,
            nextCheckAt: minutes === null ? null : now + minutes * MINUTE,
          };
        });

      const withEntry = (
        row: OpenStanding,
        entry: HiscoreEntry,
        now: number,
      ) => {
        const { metrics, endsAt } = row;
        // Their plugin can still say it, and after this everyone gets a check.
        if (isEnding(now, endsAt)) {
          return { verdict: "confirmed", change: { nextCheckAt: null } };
        }
        const { standing, verdict } = afterHiscores(
          row,
          { at: now, totals: totalsOfEntry(metrics, entry) },
          { metrics, endsAt },
        );
        // Before the end there is another check coming.
        const isAskedAgain = verdict === "too_early" && now >= endsAt;
        return {
          verdict,
          change: {
            ...standing,
            misses: 0,
            nextCheckAt: isAskedAgain ? now + BEHIND_FOR : null,
          },
        };
      };

      const addEntry = Effect.fnUntraced(function* (
        claimed: ClaimedPlayer,
        entry: HiscoreEntry,
      ) {
        const rows = yield* queries.lockOpen(claimed);
        const now = yield* Clock.currentTimeMillis;
        // The answer is about the name they had.
        const isRenamed = rows.some(
          ({ profileName }) =>
            profileName !== null && profileName !== claimed.username,
        );
        if (isRenamed) {
          yield* Effect.forEach(rows, (row) =>
            save(row, { nextCheckAt: row.nextCheckAt && now }),
          );
          return "synced" as const;
        }
        const verdicts = yield* Effect.forEach(
          rows,
          Effect.fnUntraced(function* (row) {
            const { verdict, change } = withEntry(row, entry, now);
            yield* save(row, change);
            return verdict;
          }),
        );
        return verdicts.includes("someone_else")
          ? ("competition_someone_else" as const)
          : ("competition" as const);
      });

      const addAnswer = Effect.fn("Standings.addAnswer")(function* (
        claimed: ClaimedPlayer,
        answer: HiscoreEntry | "not_found" | "down",
      ) {
        if (!Predicate.isString(answer)) {
          return yield* transaction(addEntry(claimed, answer));
        }
        yield* answer === "down"
          ? retryIn(claimed, DOWN_RETRY)
          : addMiss(claimed);
        return answer;
      });

      return Standings.of({
        addSync,
        claim: Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          // Two runs can wait for each other, for someone in two competitions.
          return yield* transaction(
            queries.claim({ now, until: now + CLAIMED_FOR }),
          );
        }),
        findReasonToSkip,
        addAnswer,
      });
    }),
  );
}
