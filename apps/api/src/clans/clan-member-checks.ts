import { Context, Effect, Layer, Option } from "effect";

import {
  type AccountNotFound,
  type Banned,
  InvalidRoster,
} from "@runeprofile/contract/site/errors";
import type { ClanList } from "@runeprofile/contract/site/plugin";
import { Timestamp } from "@runeprofile/database";
import type { AccountId } from "@runeprofile/domain/account";
import {
  agreeSince,
  isCutOff,
  missingOn,
} from "@runeprofile/domain/clan-member-checks";
import { nameKey } from "@runeprofile/domain/clan-roster";
import { isOnRoster, isValidRoster } from "@runeprofile/domain/clan-sync";

import { HiscoreChecks } from "../hiscores/hiscore-checks.ts";
import { OwnerNews } from "../owner-news/owner-news.ts";
import * as Transactions from "../platform/transactions.ts";
import { Players } from "../players/players.ts";
import * as ClanMemberChecksSql from "./clan-member-checks-sql.ts";
import * as ClanSyncsSql from "./clan-syncs-sql.ts";

/** Of a clan that loses more than half, we want to hear. */
const MANY = 10;

const millisOf = (timestamp: string) =>
  Timestamp.toEpochMicros(Timestamp.Timestamp.make(timestamp)) / 1000;

/**
 * Keeps a clan without an owner or staff here like it is in the game: a few
 * members send their list each day, and who is missing for all of them left.
 * Nobody is added and no rank changes, as nobody vouches for these lists.
 * Someone who can have another name by now has to be on the hiscores with theirs.
 */
export class ClanMemberChecks extends Context.Service<
  ClanMemberChecks,
  {
    /** Whether their plugin should send the list now. */
    readonly isAsked: (id: AccountId) => Effect.Effect<boolean>;
    /** Null when we didn't ask for it. */
    readonly send: (
      id: AccountId,
      list: Pick<ClanList, "clanName" | "members">,
    ) => Effect.Effect<
      { readonly missing: number; readonly removed: number } | null,
      AccountNotFound | Banned | InvalidRoster
    >;
    /** Each day. */
    readonly forgetOld: Effect.Effect<void>;
  }
>()("runeprofile/ClanMemberChecks") {
  static readonly layer = Layer.effect(
    ClanMemberChecks,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* ClanMemberChecksSql.make;
      const clanSyncs = yield* ClanSyncsSql.make;
      const players = yield* Players;
      const hiscoreChecks = yield* HiscoreChecks;
      const ownerNews = yield* OwnerNews;

      const isAsked = Effect.fn("ClanMemberChecks.isAsked")((id: AccountId) =>
        Effect.map(queries.findAsked(id), Option.isSome),
      );

      const check = Effect.fnUntraced(function* (
        id: AccountId,
        { clanName, members }: Pick<ClanList, "clanName" | "members">,
      ) {
        const asked = Option.getOrNull(yield* queries.findAsked(id));
        if (!asked) return null;
        const clan = { clanName: asked.clanName, takenAt: asked.now };
        const roster = { members, titles: {} };
        const isOther = nameKey(clanName) !== nameKey(clan.clanName);
        if (isOther || !isValidRoster(roster))
          return yield* new InvalidRoster();

        const profiles = yield* queries.findProfiles(clan);
        const sender = profiles.find(({ accountId }) => accountId === id);
        if (!sender || !isOnRoster(roster, sender)) {
          return yield* new InvalidRoster();
        }
        const missing = missingOn(roster, profiles, asked.ownerId);
        const times = profiles.map(({ accountId, syncedAt }) => ({
          accountId,
          syncedAt: millisOf(syncedAt),
        }));
        if (isCutOff(missing, times, millisOf(asked.now))) {
          return yield* new InvalidRoster();
        }
        yield* queries.save({
          ...clan,
          accountId: id,
          missing: missing.map(({ accountId }) => accountId),
        });
        if (missing.length === 0) {
          return { missing: 0, removed: 0, unproven: [], emptied: null };
        }
        const unproven = missing.flatMap(({ accountId, needsProofOfName }) =>
          needsProofOfName ? [accountId] : [],
        );

        const checks = (yield* queries.findChecks(clan.clanName)).map(
          ({ accountId, takenAt, missing }) => ({
            accountId,
            takenAt: millisOf(takenAt),
            missing: new Set(missing),
          }),
        );
        const seenAt = new Map(
          (yield* queries.findNames(unproven)).map(
            ({ id, seenAt }) => [id, millisOf(seenAt)] as const,
          ),
        );
        const leavers = missing.filter(
          ({ accountId, syncedAt, needsProofOfName }) => {
            const since = agreeSince(
              { accountId, syncedAt: millisOf(syncedAt) },
              checks,
            );
            return (
              since !== null &&
              (!needsProofOfName || (seenAt.get(accountId) ?? 0) > since)
            );
          },
        );
        if (leavers.length === 0) {
          return {
            missing: missing.length,
            removed: 0,
            unproven,
            emptied: null,
          };
        }
        yield* clanSyncs.lockPlayers(leavers.map(({ accountId }) => accountId));
        const gone = new Set(
          (yield* queries.removeMembers(leavers)).map((player) => player.id),
        );
        yield* queries.keepRemoved({
          accountId: id,
          takenAt: clan.takenAt,
          removed: leavers.filter(({ accountId }) => gone.has(accountId)),
        });
        return {
          missing: missing.length,
          removed: gone.size,
          unproven,
          emptied:
            gone.size >= MANY && gone.size > profiles.length / 2
              ? clan.clanName
              : null,
        };
      });

      const send = Effect.fn("ClanMemberChecks.send")(function* (
        id: AccountId,
        list: Pick<ClanList, "clanName" | "members">,
      ) {
        yield* players.get(id);
        const checked = yield* transaction(check(id, list));
        if (!checked) return null;
        const { unproven, emptied, ...counts } = checked;
        if (emptied !== null) {
          yield* ownerNews.clanEmptied(emptied, counts.removed);
        }
        yield* hiscoreChecks.requestNames(unproven);
        return counts;
      });

      return ClanMemberChecks.of({
        isAsked,
        send,
        forgetOld: queries.forgetOld(),
      });
    }),
  );
}
