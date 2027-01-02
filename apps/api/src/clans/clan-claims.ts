import { Context, Effect, Layer, Option } from "effect";

import {
  AccountNotFound,
  ClanBlocked,
  NotClanOwner,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import {
  isAbandoned,
  isProven,
  isUndisputed,
} from "@runeprofile/domain/clan-claims";

import { OwnerNews } from "../owner-news/owner-news.ts";
import { runInBackground } from "../platform/background.ts";
import * as Transactions from "../platform/transactions.ts";
import * as ClanAccessSql from "./clan-access-sql.ts";
import * as ClanClaimsSql from "./clan-claims-sql.ts";

const MEMBERS_TO_TELL_US = 5;

/** A clan with a name, and the one that the player in question has already. */
interface Locked {
  readonly clan: ClanClaimsSql.Clan;
  readonly own: ClanClaimsSql.Clan | null;
}

/** A second one to lock: of this player, or with this id. */
type OtherClan =
  { readonly ownerId: AccountId | null } | { readonly clanId: number };

interface Renamed extends ClanClaimsSql.Clan {
  /** Another clan that we know has the name that theirs seems to have now. */
  readonly isNameInUse: boolean;
}

/**
 * How a clan gets the owner and the name that it has in the game. Two clans here
 * never become one: when a clan gets the name of another, that one keeps
 * everything except its name.
 */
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
    /** Each day: gives a clan to who waited a month while nobody objected. */
    readonly giveUndisputed: Effect.Effect<void>;
    /**
     * For a transaction: the clan with this name, which it makes when there is
     * none, and another one. Nobody else can change them until it is over.
     */
    readonly lock: (
      name: string,
      other: OtherClan,
    ) => Effect.Effect<{
      readonly clan: ClanClaimsSql.Clan;
      readonly other: ClanClaimsSql.Clan | null;
    }>;
    /**
     * Makes someone the owner, or gives the clan that they have this name. For a
     * transaction that has both locked.
     */
    readonly give: (
      clan: ClanClaimsSql.Clan,
      ownerId: AccountId,
      givenBy: ClanClaimsSql.GivenBy,
    ) => Effect.Effect<void>;
    /**
     * Their own clan, when this one looks like the new name of it. Without an id
     * when we know nothing of this one yet.
     */
    readonly findRenamed: (
      clanId: number | null,
      ownerId: AccountId,
    ) => Effect.Effect<Option.Option<Renamed>>;
  }
>()("runeprofile/ClanClaims") {
  static readonly layer = Layer.effect(
    ClanClaims,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* ClanClaimsSql.make;
      const access = yield* ClanAccessSql.make;
      const ownerNews = yield* OwnerNews;

      const isInUse = (clanId: number) =>
        Effect.map(queries.isInUse(clanId), ({ isInUse }) => isInUse);

      const isStillOwner = (id: AccountId) =>
        Effect.map(
          access.findStanding(id),
          Option.exists(({ role }) => role === "owner"),
        );

      const lock = Effect.fn("ClanClaims.lock")(function* (
        name: string,
        other: OtherClan,
      ) {
        const request = { name, ownerId: null, clanId: null, ...other };
        const clans = yield* queries.addClan(name).pipe(
          Effect.andThen(queries.lockClans(request)),
          // Its name can go to another one while we wait for it.
          Effect.repeat({
            until: (clans) => clans.some(({ isNamed }) => isNamed),
          }),
        );
        const clan = yield* Effect.fromNullishOr(
          clans.find(({ isNamed }) => isNamed),
        ).pipe(Effect.orDie);
        const found = clans.find(({ id, ownerId }) =>
          "clanId" in other ? id === other.clanId : ownerId === other.ownerId,
        );
        return { clan, other: found ?? null };
      });

      const findRenamed = Effect.fn("ClanClaims.findRenamed")(function* (
        clanId: number | null,
        ownerId: AccountId,
      ) {
        const renamed = yield* queries.findRenamed(ownerId);
        if (Option.isNone(renamed)) return Option.none();
        const isNameInUse = clanId !== null && (yield* isInUse(clanId));
        return Option.some({ ...renamed.value, isNameInUse });
      });

      const give = Effect.fn("ClanClaims.give")(function* (
        clan: ClanClaimsSql.Clan,
        ownerId: AccountId,
        givenBy: ClanClaimsSql.GivenBy,
      ) {
        const renamed = yield* findRenamed(clan.id, ownerId);
        if (Option.isNone(renamed)) {
          return yield* queries.setOwner({
            accountId: ownerId,
            clanId: clan.id,
            givenBy,
          });
        }
        const { isNameInUse, ...from } = renamed.value;
        const move = { from, to: clan, givenBy };
        yield* isNameInUse ? queries.takeName(move) : queries.rename(move);
      });

      const findStanding = Effect.fnUntraced(function* (id: AccountId) {
        const standing = yield* access.findStanding(id);
        if (Option.isNone(standing)) return yield* new AccountNotFound();
        const { clanName, isGameOwner, role } = standing.value;
        if (clanName === null || !isGameOwner) return yield* new NotClanOwner();
        return { username: standing.value.username, clanName, role };
      });

      /**
       * Whether an admin has to decide, whatever members say: about a clan that
       * we blocked or someone owns, and when they would lose one of two clans.
       */
      const needsAdmin = Effect.fnUntraced(function* (
        { clan, own }: Locked,
        accountId: AccountId,
      ) {
        if (clan.isBlocked || own?.isBlocked) return true;
        if (clan.ownerId !== null && (yield* isStillOwner(clan.ownerId))) {
          return true;
        }
        if (own === null || own.id === clan.id) return false;
        const renamed = yield* queries.findRenamed(accountId);
        return Option.isNone(renamed) && (yield* isInUse(clan.id));
      });

      const isProvenFor = Effect.fnUntraced(function* (
        { clan, own }: Locked,
        accountId: AccountId,
      ) {
        const takesName =
          own !== null && own.id !== clan.id && (yield* isInUse(clan.id));
        return Option.exists(
          yield* queries.findEvidence(accountId),
          takesName ? isAbandoned : isProven,
        );
      });

      const claim = Effect.fn("ClanClaims.claim")(function* (
        accountId: AccountId,
      ) {
        const news = yield* transaction(
          Effect.gen(function* () {
            const before = yield* findStanding(accountId);
            const { clan, other: own } = yield* lock(before.clanName, {
              ownerId: accountId,
            });
            // Again, now that nobody else can change the clan.
            const { username, clanName, role } = yield* findStanding(accountId);
            if (clanName !== before.clanName) return yield* new NotClanOwner();
            if (role === "owner") return null;
            if (
              clan.isBlocked &&
              Option.isNone(yield* queries.findRenamed(accountId))
            ) {
              return yield* new ClanBlocked();
            }

            const claimed = { accountId, clanId: clan.id };
            const earlier = yield* queries.findClaim(claimed);
            // Whatever members say later, we already decided.
            if (Option.exists(earlier, ({ status }) => status === "denied")) {
              return null;
            }
            const locked = { clan, own };
            if (
              !(yield* needsAdmin(locked, accountId)) &&
              (yield* isProvenFor(locked, accountId))
            ) {
              yield* give(clan, accountId, "members");
              return null;
            }
            if (Option.isSome(earlier)) return null;
            yield* queries.addClaim(claimed);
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
        for (const { id } of yield* queries.findOwnersWhoMoved(clanName)) {
          if (Option.isNone(yield* queries.findRenamed(id))) continue;
          const evidence = yield* queries.findEvidence(id);
          if (!Option.exists(evidence, isProven)) continue;
          yield* Effect.catchTag(
            claim(id),
            ["AccountNotFound", "NotClanOwner", "ClanBlocked"],
            () => Effect.void,
          );
        }
      });

      /** None when it has to wait longer, or for an admin. */
      const giveOne = Effect.fnUntraced(function* (
        accountId: AccountId,
        clanName: string,
      ) {
        const { clan, other: own } = yield* lock(clanName, {
          ownerId: accountId,
        });
        // Again, now that nobody else can change the clan.
        const [found] = yield* queries.findOld({ accountId });
        if (found?.clanId !== clan.id) return Option.none();
        if (own !== null) {
          const renamed = yield* findRenamed(clan.id, accountId);
          const isNewName = Option.exists(renamed, (from) => !from.isNameInUse);
          if (own.isBlocked || !isNewName) return Option.none();
        }
        const evidence = yield* queries.findEvidence(accountId);
        if (!Option.exists(evidence, isUndisputed)) return Option.none();
        yield* give(clan, accountId, "time");
        return yield* access.findStanding(accountId);
      });

      const giveUndisputed = Effect.gen(function* () {
        for (const old of yield* queries.findOld({ accountId: null })) {
          const { accountId, clanName } = old;
          yield* transaction(giveOne(accountId, clanName)).pipe(
            Effect.tap(
              Option.match({
                onNone: () => Effect.void,
                onSome: ({ username }) =>
                  ownerNews.clanGiven(clanName, username),
              }),
            ),
            // The others go on. This one has another turn tomorrow.
            Effect.ignoreCause({
              log: "Error",
              message: "Giving a clan to who waited failed",
            }),
          );
        }
      }).pipe(Effect.withSpan("ClanClaims.giveUndisputed"));

      return ClanClaims.of({
        claim,
        followRename,
        giveUndisputed,
        lock,
        give,
        findRenamed,
      });
    }),
  );
}
