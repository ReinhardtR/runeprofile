import {
  Clock,
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
} from "effect";

import { Timestamp } from "@runeprofile/database";
import { nameKey } from "@runeprofile/domain/clan-roster";
import type { RosterProfile } from "@runeprofile/domain/clan-sync";
import { hasAllSkills } from "@runeprofile/domain/hiscore-checks";
import type { HiscoreEntry } from "@runeprofile/domain/hiscores";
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
import { ClanSyncs } from "./clan-syncs.ts";

/** Before the next run starts, with the 4 seconds a request can take. */
const STOP_AFTER = Duration.toMillis("45 seconds");
const BETWEEN_REQUESTS = "250 millis";
/** A name that isn't there can be there a bit later. */
const BEFORE_ASKING_AGAIN = Duration.toMillis("15 seconds");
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
      const checksPerMinute = yield* ChecksPerMinute.make;

      const savedSkills = ({ accountId }: RosterProfile) =>
        hiscoreGains.reportedSkills(accountId);

      /** Null for a name that isn't there. */
      const ask = (name: string) =>
        hiscores.find(name, "normal").pipe(
          Effect.map(Option.getOrNull),
          Effect.filterOrElse(
            (entry) => entry === null || hasAllSkills(entry),
            () => Effect.succeed("down" as const),
          ),
          Effect.catchTag("SiteUnavailable", () =>
            Effect.succeed("down" as const),
          ),
        );

      /** Whether they still have their name. */
      const learnAboutProfile = Effect.fnUntraced(function* (
        search: NameSearch,
        profile: RosterProfile,
        entry: HiscoreEntry | null,
      ) {
        const age = DateTime.distance(
          Timestamp.toDateTime(Timestamp.Timestamp.make(profile.syncedAt)),
          yield* DateTime.now,
        );
        const isLost = hasLostName(
          entry,
          yield* savedSkills(profile),
          Duration.toHours(age),
        );
        return isLost
          ? { ...search, lost: [...search.lost, profile.accountId] }
          : { ...search, kept: [...search.kept, profile.accountId] };
      });

      /** Whether it's the new name of one of these, who gets it then. */
      const learnAboutName = Effect.fnUntraced(function* (
        search: NameSearch,
        name: string,
        profiles: ReadonlyArray<RosterProfile>,
        entry: HiscoreEntry | null,
      ) {
        const key = nameKey(name);
        if (entry === null) {
          return { ...search, misses: [...search.misses, key] };
        }
        const same = yield* Effect.filter(profiles, (profile) =>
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
            name,
          ));
        if (!isRenamed) return { ...search, others: [...search.others, key] };
        yield* Effect.logInfo("Found who has another name");
        return {
          ...search,
          renamed: [...search.renamed, { before: player.username, now: name }],
        };
      });

      const makeSearcher = Effect.gen(function* () {
        const stopAt = (yield* Clock.currentTimeMillis) + STOP_AFTER;
        let failures = 0;
        let hasAnswered = false;

        /** Says if everyone is looked up. */
        return Effect.fnUntraced(function* (id: number) {
          const askedAt = new Map<string, number>();
          while (true) {
            const list = yield* clanSyncs.unexplained(id);
            if (Option.isNone(list)) return true;
            const { search, missing, unknown } = list.value;
            const question = nextQuestion(search, missing, unknown);
            if (question === null) return true;
            const name =
              question.about === "profile"
                ? question.profile.username
                : question.name;
            const now = yield* Clock.currentTimeMillis;
            const lastTime = askedAt.get(name) ?? -Infinity;
            const at = Math.max(now, lastTime + BEFORE_ASKING_AGAIN);
            if (at > stopAt || failures >= MAX_FAILURES) return false;
            yield* Effect.sleep(at - now);
            askedAt.set(name, at);
            const answer = yield* ask(name);
            yield* Effect.sleep(BETWEEN_REQUESTS);
            if (answer === "down") {
              failures++;
              // Others do get an answer, so this one can't hold up the list.
              if (!hasAnswered) return false;
            } else {
              failures = 0;
              hasAnswered = true;
            }
            const entry = answer === "down" ? null : answer;
            yield* clanSyncs.saveSearch(
              id,
              question.about === "profile"
                ? yield* learnAboutProfile(search, question.profile, entry)
                : yield* learnAboutName(search, name, question.profiles, entry),
            );
          }
        });
      });

      const run = Effect.gen(function* () {
        const lists = yield* clanSyncs.checking;
        if (lists.length === 0) return;
        const canLookUp = Option.isSome(yield* checksPerMinute);
        const search = yield* makeSearcher;
        yield* Effect.forEach(
          lists,
          (list) =>
            (canLookUp ? search(list.id) : Effect.succeed(true)).pipe(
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
      }).pipe(Effect.orDie, Effect.withSpan("RenamedMembers.run"));

      return RenamedMembers.of({ run });
    }),
  );
}
