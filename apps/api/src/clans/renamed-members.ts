import { Clock, Context, Duration, Effect, Layer, Option, Ref } from "effect";

import { Timestamp } from "@runeprofile/database";
import { nameKey } from "@runeprofile/domain/clan-roster";
import type { RosterProfile } from "@runeprofile/domain/clan-sync";
import { hasAllSkills } from "@runeprofile/domain/hiscore-checks";
import {
  type NameSearch,
  hasLostName,
  isSamePlayer,
  nextQuestion,
} from "@runeprofile/domain/name-search";

import * as ChecksPerMinute from "../hiscores/checks-per-minute.ts";
import { HiscoreGains } from "../hiscores/hiscore-gains.ts";
import { Hiscores } from "../hiscores/hiscores.ts";
import { Names } from "../names/names.ts";
import { orMiss } from "../platform/kv.ts";
import { ClanSyncs } from "./clan-syncs.ts";

/** Before the next run starts, with the 4 seconds a request can take. */
const STOP_AFTER = Duration.toMillis("45 seconds");
const BETWEEN_REQUESTS = "1 second";
/** In a row. Then the hiscores are down, and the next run tries again. */
const MAX_FAILURES = 3;

/**
 * Looks for members who aren't on a new list of their clan. When their name is
 * gone from the hiscores and someone on the list has exactly their XP, that is
 * who they are now. Who is left after that has left the clan.
 */
export class RenamedMembers extends Context.Service<
  RenamedMembers,
  {
    /** Each minute. Takes most of that minute when there is a lot to look up. */
    readonly run: Effect.Effect<void>;
  }
>()("runeprofile/RenamedMembers") {
  static readonly layer = Layer.effect(
    RenamedMembers,
    Effect.gen(function* () {
      const clanSyncs = yield* ClanSyncs;
      const names = yield* Names;
      const hiscores = yield* Hiscores;
      const hiscoreGains = yield* HiscoreGains;
      const areChecksOn = (yield* ChecksPerMinute.make).pipe(
        orMiss,
        Effect.map(Option.isSome),
      );

      const savedSkills = ({ accountId }: RosterProfile) =>
        hiscoreGains.reportedSkills(accountId);

      /** Null for a name that isn't there. None without an answer. */
      const ask = (name: string) =>
        hiscores.find(name, "normal").pipe(
          Effect.map(
            Option.match({
              onNone: () => Option.some(null),
              onSome: (entry) =>
                hasAllSkills(entry) ? Option.some(entry) : Option.none(),
            }),
          ),
          Effect.catchTag("SiteUnavailable", () => Effect.succeedNone),
        );

      /** Says if everyone is looked up. */
      const searchFor = Effect.fnUntraced(function* (
        id: number,
        stopAt: number,
        failures: Ref.Ref<number>,
      ) {
        let list = yield* clanSyncs.unexplained(id);
        while (Option.isSome(list)) {
          const { search, missing, unknown } = list.value;
          const question = nextQuestion(search, missing, unknown);
          if (question === null) return true;
          if (
            (yield* Ref.get(failures)) >= MAX_FAILURES ||
            (yield* Clock.currentTimeMillis) > stopAt
          ) {
            return false;
          }
          const answer = yield* ask(
            question.about === "profile"
              ? question.profile.username
              : question.name,
          );
          yield* Effect.sleep(BETWEEN_REQUESTS);
          if (Option.isNone(answer)) {
            yield* Ref.update(failures, (count) => count + 1);
            continue;
          }
          yield* Ref.set(failures, 0);
          const entry = answer.value;

          const learn = Effect.fnUntraced(function* (
            found: Partial<NameSearch>,
          ) {
            const next = { ...search, ...found };
            yield* clanSyncs.saveSearch(id, next);
            return Option.some({ search: next, missing, unknown });
          });

          if (question.about === "profile") {
            const { profile } = question;
            const isLost = hasLostName(entry, yield* savedSkills(profile));
            list = yield* learn(
              isLost
                ? { lost: [...search.lost, profile.accountId] }
                : { kept: [...search.kept, profile.accountId] },
            );
            continue;
          }
          const same: ReadonlyArray<RosterProfile> =
            entry === null
              ? []
              : yield* Effect.filter(question.profiles, (profile) =>
                  Effect.map(savedSkills(profile), (skills) =>
                    isSamePlayer(entry, skills),
                  ),
                );
          const [player] = same;
          const isRenamed =
            player !== undefined &&
            same.length === 1 &&
            (yield* names.rename(
              {
                id: player.accountId,
                username: player.username,
                updatedAt: Timestamp.Timestamp.make(player.syncedAt),
              },
              question.name,
            ));
          if (isRenamed) yield* Effect.logInfo("Found who has another name");
          list = isRenamed
            ? yield* clanSyncs.unexplained(id)
            : yield* learn({
                others: [...search.others, nameKey(question.name)],
              });
        }
        return true;
      });

      const run = Effect.gen(function* () {
        const lists = yield* clanSyncs.checking;
        if (lists.length === 0) return;
        const stopAt = (yield* Clock.currentTimeMillis) + STOP_AFTER;
        const canLookUp = yield* areChecksOn;
        const failures = yield* Ref.make(0);
        yield* Effect.forEach(
          lists,
          (list) =>
            (canLookUp
              ? searchFor(list.id, stopAt, failures)
              : Effect.succeed(true)
            ).pipe(
              Effect.flatMap((isDone) =>
                isDone ? clanSyncs.finishChecking(list) : Effect.void,
              ),
              // The next run tries again, and the other lists go on.
              Effect.ignoreCause({
                log: "Error",
                message: "Looking for renamed members failed",
              }),
            ),
          { discard: true },
        );
      }).pipe(Effect.withSpan("RenamedMembers.run"));

      return RenamedMembers.of({ run });
    }),
  );
}
