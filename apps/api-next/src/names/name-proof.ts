import {
  Clock,
  Context,
  DateTime,
  Effect,
  Layer,
  Option,
  Schema,
} from "effect";

import { Timestamp } from "@runeprofile/database";
import type { AccountId } from "@runeprofile/domain/account";
import { compareOwners } from "@runeprofile/domain/hiscores";
import { skillsOf } from "@runeprofile/domain/player-state";
import type { Numbers } from "@runeprofile/domain/progress";
import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape/hiscores";

import { Hiscores } from "../hiscores/hiscores.ts";
import { Kv } from "../platform/kv.ts";
import { OtherSites } from "../platform/other-sites.ts";
import * as PlayersSql from "../players/players-sql.ts";
import type { Holder } from "./names-sql.ts";

export interface Claimant {
  readonly id: AccountId;
  readonly accountType: number;
  readonly skills: Numbers;
}

const DAY = 86_400_000;
/**
 * The hiscores only change when someone logs out, so whoever is playing can
 * look wrong on them.
 */
const MIN_IDLE_DAYS = 1;
/** Then nothing but the hiscores has to say that they don't have it anymore. */
const LONG_IDLE_DAYS = 14;

/** Of Wise Old Man. */
const NameChanges = Schema.Array(
  Schema.Struct({
    newName: Schema.String,
    /** Null until someone approved it. */
    resolvedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  }),
);

/** These are the same character in the game. */
const normalize = (name: string) => name.toLowerCase().replace(/[_\-\s]/g, " ");

/**
 * Tells if a name that two players say is theirs belongs to the one that asks.
 * Anyone can send us a sync, so that is never enough: the hiscores have to show
 * the XP of who asks, and not of who has the name. On top of that the other one
 * has XP that is gone from there, or Wise Old Man knows of a name change, or
 * they haven't synced for long.
 */
export class NameProof extends Context.Service<
  NameProof,
  {
    readonly isOwner: (
      name: string,
      claimant: Claimant,
      holder: Holder,
    ) => Effect.Effect<boolean>;
  }
>()("runeprofile/NameProof") {
  static readonly layer = Layer.effect(
    NameProof,
    Effect.gen(function* () {
      const hiscores = yield* Hiscores;
      const otherSites = yield* OtherSites;
      const kv = yield* Kv;
      const playersQueries = yield* PlayersSql.make;

      const xpOf = Effect.fnUntraced(function* (id: AccountId) {
        const saved = yield* playersQueries.findXp(id);
        return Object.fromEntries(
          skillsOf(Option.getOrNull(saved)?.xp ?? null).map(({ name, xp }) => [
            name,
            xp,
          ]),
        );
      });

      const hasChangedName = Effect.fnUntraced(function* (
        name: string,
        since: DateTime.Utc,
      ) {
        const changes = yield* otherSites.get(
          `https://api.wiseoldman.net/v2/players/${encodeURIComponent(name)}/names`,
          NameChanges,
        );
        return Option.getOrElse(changes, () => []).some(
          ({ newName, resolvedAt }) =>
            resolvedAt !== null &&
            normalize(newName) === normalize(name) &&
            DateTime.isGreaterThan(resolvedAt, since),
        );
      });

      /** Why they aren't, or null when they are. */
      const findDoubt = Effect.fnUntraced(function* (
        name: string,
        claimant: Claimant,
        holder: Holder,
        idleDays: number,
      ) {
        const entry = yield* hiscores.find(name, "normal");
        if (Option.isNone(entry)) return "no-hiscores";
        const owners = compareOwners(
          entry.value,
          claimant.skills,
          yield* xpOf(holder.id),
        );
        if (owners === null) return "no-hiscores";
        if (!owners.claimantMatches) return "claimant-mismatch";
        if (!owners.holderMismatches) return "holder-matches";
        if (owners.holderHasMore || idleDays >= LONG_IDLE_DAYS) return null;
        // Last, as they only take so many requests.
        return (yield* hasChangedName(
          name,
          Timestamp.toDateTime(holder.updatedAt),
        ))
          ? null
          : "uncorroborated";
      });

      const isOwner = Effect.fn("NameProof.isOwner")(function* (
        name: string,
        claimant: Claimant,
        holder: Holder,
      ) {
        const lastSync = Timestamp.toDateTime(holder.updatedAt);
        const idleDays =
          ((yield* Clock.currentTimeMillis) - lastSync.epochMilliseconds) / DAY;
        if (idleDays < MIN_IDLE_DAYS) return false;
        // Theirs can keep someone who took another name.
        const areNormal = [claimant, holder].every(
          ({ accountType }) =>
            getHiscoreLeaderboardForAccountType(accountType) === "normal",
        );
        if (!areNormal) return false;

        const key = `name-check:${claimant.id}:${name.toLowerCase()}`;
        if (yield* kv.isMarked(key)) return false;
        const doubt = yield* findDoubt(name, claimant, holder, idleDays).pipe(
          Effect.catchTag("SiteUnavailable", () =>
            Effect.succeed("unavailable"),
          ),
        );
        yield* Effect.logInfo("Checked whose name it is", {
          result: doubt ?? "proven",
        });
        if (doubt === null) return true;
        yield* kv.mark(key, doubt, {
          expiresIn: doubt === "unavailable" ? "5 minutes" : "1 hour",
        });
        return false;
      }, Effect.orDie);

      return NameProof.of({ isOwner });
    }),
  );
}
