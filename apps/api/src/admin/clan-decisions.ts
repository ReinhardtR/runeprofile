import { Context, Effect, Layer, Option } from "effect";

import type {
  ClanBlock,
  ClanCandidate,
  ClanClaimDenial,
  ClanGrant,
  ClanNameReturn,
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
    readonly giveNameBack: (
      request: ClanNameReturn,
    ) => Effect.Effect<void, NotDone>;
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
        const { clanId } = standing.value;
        const renamed = Option.getOrNull(
          yield* claims.findRenamed(clanId, accountId),
        );
        return {
          ...evidence.value,
          clanId,
          renamedFrom: renamed?.name ?? null,
          isNameInUse: renamed?.isNameInUse ?? false,
        };
      });

      const give = Effect.fn("ClanDecisions.give")(
        ({ accountId, clanName, evidence: seen, ownerId }: ClanGrant) =>
          transaction(
            Effect.gen(function* () {
              const { clan } = yield* claims.lock(clanName, {
                ownerId: accountId,
              });
              if (clan.ownerId !== ownerId || accountId === ownerId) {
                return yield* otherOwner(clan.name);
              }
              const now = yield* check({ accountId, clanName });
              // Their own clan can get the name of a blocked one.
              if (clan.isBlocked && now.renamedFrom === null) {
                return yield* notDone(
                  `${clan.name} is blocked, so nobody can own it.`,
                );
              }
              const isOtherClan =
                seen.clanId !== null && seen.clanId !== now.clanId;
              if (
                isOtherClan ||
                !isNoWorse(now, seen) ||
                now.renamedFrom !== seen.renamedFrom ||
                now.isNameInUse !== seen.isNameInUse ||
                // They can be in the clan that would lose its name.
                (now.isNameInUse && now.silent > seen.silent)
              ) {
                return yield* notDone(
                  "What speaks for and against them changed since you looked. Nothing was done.",
                );
              }
              yield* claims.give(clan, accountId, "admin");
            }),
          ),
      );

      const deny = Effect.fn("ClanDecisions.deny")((denial: ClanClaimDenial) =>
        transaction(
          Effect.gen(function* () {
            // Or it could be granted at the same time.
            yield* claims.lock(denial.clanName, { ownerId: null });
            const denied = yield* queries.denyClaim(denial);
            if (Option.isNone(denied)) {
              return yield* notDone(
                "This claim changed since you looked. Nothing was done.",
              );
            }
          }),
        ),
      );

      const takeBack = Effect.fn("ClanDecisions.takeBack")(
        ({ clanName, ownerId }: ClanTakeover) =>
          transaction(
            Effect.gen(function* () {
              const { clan } = yield* claims.lock(clanName, { ownerId });
              if (clan.ownerId !== ownerId) {
                return yield* otherOwner(clan.name);
              }
              yield* queries.takeBack({ clanId: clan.id, ownerId });
            }),
          ),
      );

      const giveNameBack = Effect.fn("ClanDecisions.giveNameBack")(
        ({ clanId, clanName }: ClanNameReturn) =>
          transaction(
            Effect.gen(function* () {
              const { clan, other } = yield* claims.lock(clanName, { clanId });
              if (other === null || other.hasName || other.name !== clanName) {
                return yield* notDone(
                  "This clan changed since you looked. Nothing was done.",
                );
              }
              const { isInUse } = yield* claimsQueries.isInUse(clan.id);
              if (isInUse) {
                return yield* notDone(
                  `Another clan is called ${clan.name} now. Nothing was done.`,
                );
              }
              yield* claimsQueries.rename({
                from: other,
                to: { ...clan, name: clanName },
                givenBy: "admin",
              });
            }),
          ),
      );

      const setBlocked = Effect.fn("ClanDecisions.setBlocked")(
        ({ clanId, clanName, isBlocked }: ClanBlock) =>
          transaction(
            Effect.gen(function* () {
              const { clan } = yield* claims.lock(clanName, { ownerId: null });
              const { id, name } = clan;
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

      return ClanDecisions.of({
        check,
        give,
        deny,
        takeBack,
        giveNameBack,
        setBlocked,
      });
    }),
  );
}
