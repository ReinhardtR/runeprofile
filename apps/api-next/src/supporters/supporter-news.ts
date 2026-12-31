import { Effect, Option, Schema } from "effect";

import type { AccountId } from "@runeprofile/domain/account";
import type { SupportTier } from "@runeprofile/domain/perks";

import { OwnerNews } from "../owner-news/owner-news.ts";
import { Background } from "../platform/background.ts";
import { Kv, orMiss } from "../platform/kv.ts";
import * as Transactions from "../platform/transactions.ts";
import type { PatreonEvent } from "./patreon.ts";
import * as SupportersSql from "./supporters-sql.ts";

const Joined = Schema.Struct({ since: Schema.NullOr(Schema.String) });

/** Patreon tries again for up to nine days when we failed. */
const REPEATS_FOR = "10 days";

interface ConnectedProfile {
  readonly accountId: AccountId;
  readonly username: string;
  readonly userId: string;
  readonly tier: SupportTier;
}

const connectedKey = (accountId: AccountId, userId: string) =>
  `patreon:told-connected:${accountId}:${userId}`;

/** Tells ourselves who began to support us, and each of it once. */
export const make = Effect.gen(function* () {
  const kv = yield* Kv;
  const ownerNews = yield* OwnerNews;
  const transaction = yield* Transactions.make;
  const queries = yield* SupportersSql.make;

  const remember = Effect.catch((error) =>
    Effect.logError("Remembering supporter news failed", error),
  );

  /** One at a time, as Patreon can send it twice at the same moment. */
  const isRepeated = ({ userId, memberSince: since }: PatreonEvent) =>
    transaction(
      Effect.gen(function* () {
        yield* queries.lockPatreon(userId);
        const key = `patreon:told-joined:${userId}`;
        const told = yield* orMiss(kv.get(key, Joined));
        // Another date is someone who left and came back.
        if (
          Option.isSome(told) &&
          (since === null ||
            told.value.since === null ||
            since === told.value.since)
        ) {
          return true;
        }
        yield* remember(
          kv.put(key, Joined, { since }, { expiresIn: REPEATS_FOR }),
        );
        return false;
      }),
    );

  const newMember = Effect.fnUntraced(function* (event: PatreonEvent) {
    const background = yield* Background;
    yield* background.run(
      "Telling of a new member",
      Effect.gen(function* () {
        if (!(yield* isRepeated(event))) yield* ownerNews.newMember(event);
      }),
    );
  });

  const tellConnected = Effect.fnUntraced(function* ({
    accountId,
    username,
    userId,
    tier,
  }: ConnectedProfile) {
    yield* ownerNews.patreonConnected(username, tier);
    yield* remember(
      kv.mark(connectedKey(accountId, userId), "told", {
        expiresIn: "365 days",
      }),
    );
  });

  const patreonConnected = Effect.fnUntraced(function* (
    profile: Omit<ConnectedProfile, "tier"> & {
      readonly tier: SupportTier | null;
    },
  ) {
    const { tier, accountId, userId } = profile;
    const background = yield* Background;
    yield* background.run(
      "Telling of a connected Patreon",
      tier === null
        ? // We tell it when they pay. Until then, anyone can connect one.
          remember(kv.remove(connectedKey(accountId, userId)))
        : tellConnected({ ...profile, tier }),
    );
  });

  /** For a profile that had this Patreon already, but no tier. */
  const newSupporter = Effect.fnUntraced(function* (profile: ConnectedProfile) {
    const background = yield* Background;
    yield* background.run(
      "Telling of a connected Patreon",
      Effect.gen(function* () {
        const key = connectedKey(profile.accountId, profile.userId);
        const wasTold = yield* Effect.orElseSucceed(
          kv.isMarked(key),
          () => false,
        );
        // Their support only stopped for a while.
        if (!wasTold) yield* tellConnected(profile);
      }),
    );
  });

  return { newMember, patreonConnected, newSupporter };
});
