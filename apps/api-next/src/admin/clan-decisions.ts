import { Context, Effect, Layer, Option } from "effect";

import type {
  ClanBlock,
  ClanCandidate,
  ClanClaimDenial,
  ClanGrant,
  ClanOwnerCheck,
  ClanTakeover,
} from "@runeprofile/contract/admin-rpc";
import { isNoWorse } from "@runeprofile/domain/clan-claims";

import * as ClanAccessSql from "../clans/clan-access-sql.ts";
import * as ClanClaimsSql from "../clans/clan-claims-sql.ts";
import { ClanClaims } from "../clans/clan-claims.ts";
import * as Transactions from "../platform/transactions.ts";
import * as ClanDecisionsSql from "./clan-decisions-sql.ts";
import { type NotDone, notDone } from "./not-done.ts";

const otherOwner = (clanName: string) =>
  notDone(
    `The owner of ${clanName} changed since you looked. Nothing was done.`,
  );

/** Who owns a clan, when members can't settle it. */
export class ClanDecisions extends Context.Service<
  ClanDecisions,
  {
    /** Only for who has the owner's rank in this clan. */
    readonly check: (
      candidate: ClanCandidate,
    ) => Effect.Effect<ClanOwnerCheck, NotDone>;
    /** Also away from someone else. Who they picked as staff stays. */
    readonly give: (grant: ClanGrant) => Effect.Effect<void, NotDone>;
    readonly deny: (denial: ClanClaimDenial) => Effect.Effect<void, NotDone>;
    readonly takeBack: (takeover: ClanTakeover) => Effect.Effect<void, NotDone>;
    readonly setBlocked: (block: ClanBlock) => Effect.Effect<void, NotDone>;
  }
>()("runeprofile/ClanDecisions") {
  static readonly layer = Layer.effect(
    ClanDecisions,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* ClanDecisionsSql.make;
      const claimsQueries = yield* ClanClaimsSql.make;
      const access = yield* ClanAccessSql.make;
      const claims = yield* ClanClaims;

      const check = Effect.fn("ClanDecisions.check")(function* ({
        accountId,
        clanName,
      }: ClanCandidate) {
        const standing = Option.filter(
          yield* access.findStanding(accountId),
          (now) =>
            now.isGameOwner &&
            now.clanName?.toLowerCase() === clanName.toLowerCase(),
        );
        const evidence = yield* claimsQueries.findEvidence(accountId);
        if (Option.isNone(standing) || Option.isNone(evidence)) {
          return yield* notDone(
            `They don't have the owner's rank in ${clanName} anymore.`,
          );
        }
        const renamed = yield* claims.findRenamed(
          standing.value.clanId,
          accountId,
        );
        return {
          ...evidence.value,
          renamedFrom: Option.match(renamed, {
            onNone: () => null,
            onSome: ({ name }) => name,
          }),
        };
      });

      const give = Effect.fn("ClanDecisions.give")(
        ({ accountId, clanName, evidence: seen, ownerId }: ClanGrant) =>
          transaction(
            Effect.gen(function* () {
              const clan = yield* claimsQueries.lockClan(clanName);
              if (clan.ownerId !== ownerId || accountId === ownerId) {
                return yield* otherOwner(clan.name);
              }
              const standing = yield* access.findStanding(accountId);
              if (Option.exists(standing, ({ isBlocked }) => isBlocked)) {
                return yield* notDone(
                  `${clan.name} is blocked, so nobody can own it.`,
                );
              }
              const now = yield* check({ accountId, clanName });
              if (
                !isNoWorse(now, seen) ||
                now.renamedFrom !== seen.renamedFrom
              ) {
                return yield* notDone(
                  "What speaks for and against them changed since you looked. Nothing was done.",
                );
              }
              yield* claims.give(clan, accountId);
            }),
          ),
      );

      const deny = Effect.fn("ClanDecisions.deny")(function* (
        denial: ClanClaimDenial,
      ) {
        const denied = yield* queries.denyClaim(denial);
        if (Option.isNone(denied)) {
          return yield* notDone(
            "This claim changed since you looked. Nothing was done.",
          );
        }
      });

      const takeBack = Effect.fn("ClanDecisions.takeBack")(
        ({ clanName, ownerId }: ClanTakeover) =>
          transaction(
            Effect.gen(function* () {
              const clan = yield* claimsQueries.lockClan(clanName);
              if (clan.ownerId !== ownerId) {
                return yield* otherOwner(clan.name);
              }
              yield* queries.takeBack({ clanId: clan.id, ownerId });
            }),
          ),
      );

      const setBlocked = Effect.fn("ClanDecisions.setBlocked")(
        ({ clanId, clanName, isBlocked }: ClanBlock) =>
          transaction(
            Effect.gen(function* () {
              const { id, name } = yield* claimsQueries.lockClan(clanName);
              if (clanId !== null && clanId !== id) {
                return yield* notDone(
                  `That clan isn't called ${clanName} anymore. Nothing was done.`,
                );
              }
              const changed = yield* queries.setBlocked({
                clanId: id,
                isBlocked,
              });
              if (Option.isNone(changed)) {
                return yield* notDone(
                  isBlocked
                    ? `${name} is blocked already.`
                    : `${name} isn't blocked anymore.`,
                );
              }
            }),
          ),
      );

      return ClanDecisions.of({ check, give, deny, takeBack, setBlocked });
    }),
  );
}
