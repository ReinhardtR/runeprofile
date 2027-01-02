import { Context, Effect, Layer, Option } from "effect";

import type { ClanManagement } from "@runeprofile/contract/site/customize";
import {
  AccountNotFound,
  ClanStaffFull,
  NotClanMember,
  NotClanOwner,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import { MAX_CLAN_STAFF } from "@runeprofile/domain/clan";

import * as Transactions from "../platform/transactions.ts";
import * as ClanAccessSql from "./clan-access-sql.ts";
import { ClanAccess } from "./clan-access.ts";
import * as ClanClaimsSql from "./clan-claims-sql.ts";
import { ClanClaims } from "./clan-claims.ts";
import * as ClanStaffSql from "./clan-staff-sql.ts";

/** Whom an owner lets help to run their clan. */
export class ClanStaff extends Context.Service<
  ClanStaff,
  {
    /** What a player sees about running the clan they are in. Null without one. */
    readonly management: (
      id: AccountId,
    ) => Effect.Effect<ClanManagement | null, AccountNotFound>;
    readonly add: (
      ownerId: AccountId,
      member: string,
    ) => Effect.Effect<void, NotClanOwner | NotClanMember | ClanStaffFull>;
    readonly remove: (
      ownerId: AccountId,
      member: string,
    ) => Effect.Effect<void, NotClanOwner | NotClanMember>;
  }
>()("runeprofile/ClanStaff") {
  static readonly layer = Layer.effect(
    ClanStaff,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const access = yield* ClanAccess;
      const queries = yield* ClanStaffSql.make;
      const standings = yield* ClanAccessSql.make;
      const claims = yield* ClanClaims;
      const claimsQueries = yield* ClanClaimsSql.make;

      const management = Effect.fn("ClanStaff.management")(function* (
        id: AccountId,
      ) {
        const standing = yield* standings.findStanding(id);
        if (Option.isNone(standing)) return yield* new AccountNotFound();
        const { clanName, clanId, isGameOwner, isBlocked, role } =
          standing.value;
        if (clanName === null) return null;
        const mayClaim = isGameOwner && role !== "owner";
        const claim =
          mayClaim && clanId !== null
            ? yield* claimsQueries.findClaim({ accountId: id, clanId })
            : Option.none();
        const renamed = mayClaim
          ? Option.getOrNull(yield* claims.findRenamed(clanId, id))
          : null;
        // Theirs isn't the clan that we blocked, which only has that name here.
        const isTheirsBlocked = isBlocked && renamed === null;
        return {
          role,
          isBlocked: isTheirsBlocked,
          canClaim: mayClaim && !isTheirsBlocked && Option.isNone(claim),
          renamedFrom:
            renamed?.hasName && !renamed.isBlocked ? renamed.name : null,
          claim: Option.match(claim, {
            onNone: () => null,
            onSome: ({ status }) => status,
          }),
          isNameInUse: renamed?.isNameInUse ?? false,
          staff:
            role === null || clanId === null
              ? []
              : yield* queries.findStaff(clanId),
        };
      });

      /** Runs a change by the owner, who can't lose the clan meanwhile. */
      const asOwner = <A, E, R>(
        id: AccountId,
        change: (clanId: number) => Effect.Effect<A, E, R>,
      ) =>
        transaction(
          Effect.gen(function* () {
            const mandate = yield* access.lock(id);
            if (Option.isNone(mandate) || mandate.value.role !== "owner") {
              return yield* new NotClanOwner();
            }
            return yield* change(mandate.value.clanId);
          }),
        );

      const add = Effect.fn("ClanStaff.add")(
        (ownerId: AccountId, name: string) =>
          asOwner(
            ownerId,
            Effect.fnUntraced(function* (clanId) {
              const found = yield* queries.findMember({
                clanId,
                username: name,
              });
              if (Option.isNone(found) || found.value.id === ownerId) {
                return yield* new NotClanMember();
              }
              const member = { accountId: found.value.id, clanId };
              const { total } = yield* queries.countOthers(member);
              if (total >= MAX_CLAN_STAFF) return yield* new ClanStaffFull();
              yield* queries.add(member);
            }),
          ),
      );

      const remove = Effect.fn("ClanStaff.remove")(
        (ownerId: AccountId, username: string) =>
          asOwner(
            ownerId,
            Effect.fnUntraced(function* (clanId) {
              const removed = yield* queries.remove({ clanId, username });
              if (Option.isNone(removed)) return yield* new NotClanMember();
            }),
          ),
      );

      return ClanStaff.of({ management, add, remove });
    }),
  );
}
