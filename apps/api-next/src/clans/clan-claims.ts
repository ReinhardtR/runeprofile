import { Context, Effect, Layer, Option } from "effect";

import {
  AccountNotFound,
  ClanBlocked,
  NotClanOwner,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import { isProven } from "@runeprofile/domain/clan-claims";

import { OwnerNews } from "../owner-news/owner-news.ts";
import { runInBackground } from "../platform/background.ts";
import * as Transactions from "../platform/transactions.ts";
import * as ClanAccessSql from "./clan-access-sql.ts";
import * as ClanClaimsSql from "./clan-claims-sql.ts";

const MEMBERS_TO_TELL_US = 5;

/** How a clan gets the owner that it has in the game. */
export class ClanClaims extends Context.Service<
  ClanClaims,
  {
    /**
     * Claims the clan that they are in. It is theirs right away when enough
     * members back it up. Otherwise an admin looks at it.
     */
    readonly claim: (
      id: AccountId,
    ) => Effect.Effect<void, AccountNotFound | NotClanOwner | ClanBlocked>;
    /**
     * Gives a claimed clan its new name, once its owner and enough members say
     * that they are in one with this name. That takes as much as a claim on it
     * would, or it would be the easy way to get one.
     */
    readonly followRename: (clanName: string) => Effect.Effect<void>;
    /**
     * Makes someone the owner, or gives the clan that they have this new name.
     * For a transaction that has the clan locked.
     */
    readonly give: (
      clan: ClanClaimsSql.Clan,
      ownerId: AccountId,
    ) => Effect.Effect<void>;
    /**
     * Their own clan, when this one looks like the new name of it. Without an id
     * when we know nothing of this one yet.
     */
    readonly findRenamed: (
      clanId: number | null,
      ownerId: AccountId,
    ) => Effect.Effect<Option.Option<ClanClaimsSql.RenamedClan>>;
  }
>()("runeprofile/ClanClaims") {
  static readonly layer = Layer.effect(
    ClanClaims,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* ClanClaimsSql.make;
      const access = yield* ClanAccessSql.make;
      const ownerNews = yield* OwnerNews;

      const isEnough = (id: AccountId) =>
        Effect.map(queries.findEvidence(id), Option.exists(isProven));

      const isStillOwner = (id: AccountId) =>
        Effect.map(
          access.findStanding(id),
          Option.exists(({ role }) => role === "owner"),
        );

      const findRenamed = Effect.fn("ClanClaims.findRenamed")(function* (
        clanId: number | null,
        ownerId: AccountId,
      ) {
        const renamed = yield* queries.findRenamed(ownerId);
        if (Option.isNone(renamed) || clanId === null) return renamed;
        const { isInUse } = yield* queries.isInUse(clanId);
        return isInUse ? Option.none() : renamed;
      });

      const give = Effect.fn("ClanClaims.give")(function* (
        clan: ClanClaimsSql.Clan,
        ownerId: AccountId,
      ) {
        yield* Option.match(yield* findRenamed(clan.id, ownerId), {
          onNone: () =>
            queries.setOwner({ accountId: ownerId, clanId: clan.id }),
          onSome: (from) => queries.rename({ from, to: clan, ownerId }),
        });
      });

      const findStanding = Effect.fnUntraced(function* (id: AccountId) {
        const standing = yield* access.findStanding(id);
        if (Option.isNone(standing)) return yield* new AccountNotFound();
        const { clanName, isGameOwner, isBlocked, role } = standing.value;
        if (clanName === null || !isGameOwner) return yield* new NotClanOwner();
        if (isBlocked) return yield* new ClanBlocked();
        return { username: standing.value.username, clanName, role };
      });

      const claim = Effect.fn("ClanClaims.claim")(function* (
        accountId: AccountId,
      ) {
        const news = yield* transaction(
          Effect.gen(function* () {
            const before = yield* findStanding(accountId);
            const clan = yield* queries.lockClan(before.clanName);
            // Again, now that nobody else can change the clan.
            const { username, clanName, role } = yield* findStanding(accountId);
            if (clanName !== before.clanName) return yield* new NotClanOwner();
            if (role === "owner") return null;

            const own = { accountId, clanId: clan.id };
            const earlier = yield* queries.findClaim(own);
            // Whatever members say later, we already decided.
            if (Option.exists(earlier, ({ status }) => status === "denied")) {
              return null;
            }
            // Never automatic from someone who still owns it in the game.
            const isFree =
              clan.ownerId === null || !(yield* isStillOwner(clan.ownerId));
            if (isFree && (yield* isEnough(accountId))) {
              yield* give(clan, accountId);
              return null;
            }
            if (Option.isSome(earlier)) return null;
            yield* queries.addClaim(own);
            // Anyone can make up a clan. The admin app lists those too.
            const { total } = yield* queries.countMembers(clan.name);
            return total < MEMBERS_TO_TELL_US
              ? null
              : { clanName: clan.name, username };
          }),
        );
        if (news !== null) {
          yield* runInBackground(
            "Telling of a clan claim",
            ownerNews.clanClaim(news.clanName, news.username),
          );
        }
      });

      const followRename = Effect.fn("ClanClaims.followRename")(function* (
        clanName: string,
      ) {
        const owner = yield* queries.findOwnerWhoMoved(clanName);
        if (Option.isNone(owner)) return;
        const { id } = owner.value;
        if (Option.isNone(yield* queries.findRenamed(id))) return;
        if (!(yield* isEnough(id))) return;
        yield* Effect.catchTag(
          claim(id),
          ["AccountNotFound", "NotClanOwner", "ClanBlocked"],
          () => Effect.void,
        );
      });

      return ClanClaims.of({ claim, followRename, give, findRenamed });
    }),
  );
}
