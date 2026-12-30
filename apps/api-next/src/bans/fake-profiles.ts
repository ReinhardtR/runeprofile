import { Array, Context, Effect, Layer, Option } from "effect";

import { NotRealGame, Unverified } from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import { fakeSignOf } from "@runeprofile/domain/fake-profiles";
import { isOnHiscores } from "@runeprofile/domain/hiscores";
import type { Numbers } from "@runeprofile/domain/progress";
import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape/hiscores";

import { Hiscores } from "../hiscores/hiscores.ts";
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

        const boards = Array.dedupe([
          getHiscoreLeaderboardForAccountType(accountType),
          "normal" as const,
        ]);
        const lookups = yield* Effect.all(
          boards.map((board) => hiscores.find(username, board)),
          { concurrency: "unbounded", mode: "result" },
        );
        const entries = Array.getSomes(Array.getSuccesses(lookups));
        if (entries.some((entry) => isOnHiscores(entry, skills))) return;
        if (Array.getFailures(lookups).length > 0) {
          return yield* new Unverified();
        }

        const refusal = yield* queries.saveRefusal({
          accountId: id,
          username,
          sign,
          isOnHiscores: entries.length > 0,
        });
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
            ownerNews.automaticBan(username, sign),
          );
        } else if (Option.isNone(before)) {
          yield* background.run(
            "Telling of a refused profile",
            ownerNews.refusedProfile(username, {
              sign,
              isOnHiscores: entries.length > 0,
            }),
          );
        }
        return yield* new NotRealGame();
      });

      return FakeProfiles.of({ refuse, forget: queries.forgetRefusal });
    }),
  );
}
