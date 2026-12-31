import { Array, Context, DateTime, Effect, Layer, Option } from "effect";

import { NotRealGame, Unverified } from "@runeprofile/contract/site/errors";
import { Timestamp } from "@runeprofile/database";
import type { AccountId } from "@runeprofile/domain/account";
import { fakeSignOf } from "@runeprofile/domain/fake-profiles";
import { isEntryOf } from "@runeprofile/domain/hiscores";
import type { Numbers } from "@runeprofile/domain/progress";
import type { FakeProfile } from "@runeprofile/runescape/fake-profile-report";
import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape/hiscores";

import { Hiscores } from "../hiscores/hiscores.ts";
import * as NamesSql from "../names/names-sql.ts";
import { OwnerNews } from "../owner-news/owner-news.ts";
import { Background } from "../platform/background.ts";
import * as BansSql from "./bans-sql.ts";
import { Bans } from "./bans.ts";

interface NewProfile {
  readonly id: AccountId;
  readonly username: string;
  readonly accountType: number;
  readonly skills: Numbers;
  readonly quests: Numbers;
  readonly items: Numbers;
  readonly clan?: { readonly name: string | null } | undefined;
}

/** Before those, a real player gets the time to show up as one. */
const MIN_DAYS_REFUSED = 3;
const MIN_DAYS_SINCE_FIRST = 7;

/**
 * Keeps out profiles from private servers, where the plugin works too.
 *
 * The same data can come from a real player: old plugins also synced on special
 * worlds, where people start with made-up stats. So nobody is held to it. They
 * get their profile as soon as they sync something normal, and are only banned
 * when that keeps not happening and the hiscores never knew their name.
 */
export class FakeProfiles extends Context.Service<
  FakeProfiles,
  {
    /** Fails for a profile that shouldn't be made. */
    readonly refuse: (
      profile: NewProfile,
    ) => Effect.Effect<void, NotRealGame | Unverified>;
    /** Being let in lasts until there is a profile. */
    readonly forget: (id: AccountId) => Effect.Effect<void>;
  }
>()("runeprofile/FakeProfiles") {
  static readonly layer = Layer.effect(
    FakeProfiles,
    Effect.gen(function* () {
      const queries = yield* BansSql.make;
      const namesQueries = yield* NamesSql.make;
      const hiscores = yield* Hiscores;
      const bans = yield* Bans;
      const ownerNews = yield* OwnerNews;

      const refuse = Effect.fn("FakeProfiles.refuse")(function* (
        profile: NewProfile,
      ) {
        const { id, username, accountType, skills } = profile;
        const sign = fakeSignOf(profile);
        if (sign === null) return;
        const before = yield* queries.findRefusal(id);
        if (Option.isSome(before) && before.value.isAllowed) return;

        const leaderboards = Array.dedupe([
          getHiscoreLeaderboardForAccountType(accountType),
          "normal" as const,
        ]);
        const [found, failures] = yield* Effect.partition(
          leaderboards,
          (leaderboard) => hiscores.find(username, leaderboard),
          { concurrency: "unbounded" },
        );
        const entries = Array.getSomes(found);
        if (entries.some((entry) => isEntryOf(entry, skills))) return;
        if (failures.length > 0) {
          return yield* new Unverified();
        }

        const refusal = yield* queries.saveRefusal({
          accountId: id,
          username,
          sign,
          isOnHiscores: entries.length > 0,
        });
        const describeProfile = namesQueries
          .findHolder({ name: username, except: id })
          .pipe(
            Effect.map(
              Option.match({
                onNone: () => null,
                onSome: ({ updatedAt }) =>
                  DateTime.toDate(Timestamp.toDateTime(updatedAt)),
              }),
            ),
            // They are only told of once, so rather without it than never.
            Effect.catchCause((cause) =>
              Effect.as(
                Effect.logError("Looking up a refused name", cause),
                undefined,
              ),
            ),
            Effect.map((sameNameUpdatedAt): FakeProfile => ({
              ...profile,
              sign,
              hiscores: entries[0] ?? null,
              sameNameUpdatedAt,
            })),
          );
        const background = yield* Background;
        const staysFake =
          !refusal.isAllowed &&
          !refusal.isOnHiscores &&
          refusal.days >= MIN_DAYS_REFUSED &&
          refusal.daysSinceFirst >= MIN_DAYS_SINCE_FIRST;
        if (staysFake) {
          yield* bans
            .ban({
              accountId: id,
              username,
              reason: "private_server",
              isAutomatic: true,
              removesProfile: false,
            })
            .pipe(Effect.orDie);
          yield* background.run(
            "Telling of a ban",
            Effect.flatMap(describeProfile, (described) =>
              ownerNews.automaticBan(username, described, refusal.days),
            ),
          );
        } else if (Option.isNone(before)) {
          yield* background.run(
            "Telling of a refused profile",
            Effect.flatMap(describeProfile, (described) =>
              ownerNews.refusedProfile(
                username,
                described,
                entries.length > 0
                  ? "Gets a profile once it syncs normal data. Never banned by itself, because the hiscores know the name."
                  : `Gets a profile once it syncs normal data. Banned if this happens on ${MIN_DAYS_REFUSED} different days, at least ${MIN_DAYS_SINCE_FIRST} days after today.`,
              ),
            ),
          );
        }
        return yield* new NotRealGame();
      });

      return FakeProfiles.of({ refuse, forget: queries.forgetRefusal });
    }),
  );
}
