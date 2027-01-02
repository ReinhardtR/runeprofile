import { Context, Effect, Layer, Option } from "effect";

import type { AccountId } from "@runeprofile/domain/account";
import type { ClanRole } from "@runeprofile/domain/clan";

import * as ClanAccessSql from "./clan-access-sql.ts";

export interface ClanMandate {
  readonly clanId: number;
  readonly clanName: string;
  readonly role: ClanRole;
}

const mandateOf = (
  standing: Option.Option<ClanAccessSql.Standing>,
): Option.Option<ClanMandate> =>
  Option.flatMap(standing, ({ clanId, clanName, role }) =>
    clanId === null || clanName === null || role === null
      ? Option.none()
      : Option.some({ clanId, clanName, role }),
  );

/** Who may run a clan. */
export class ClanAccess extends Context.Service<
  ClanAccess,
  {
    /**
     * For the owner who claimed the clan they are in, and the staff they picked.
     * None for everyone else, and for a clan that we blocked.
     */
    readonly find: (id: AccountId) => Effect.Effect<Option.Option<ClanMandate>>;
    /**
     * The same, for a transaction that changes the clan: until it is over, no
     * other one can.
     */
    readonly lock: (id: AccountId) => Effect.Effect<Option.Option<ClanMandate>>;
    /** For what we do ourselves, without anyone who has to be allowed to. */
    readonly lockClan: (clanId: number) => Effect.Effect<void>;
  }
>()("runeprofile/ClanAccess") {
  static readonly layer = Layer.effect(
    ClanAccess,
    Effect.gen(function* () {
      const queries = yield* ClanAccessSql.make;

      const find = Effect.fn("ClanAccess.find")((id: AccountId) =>
        Effect.map(queries.findStanding(id), mandateOf),
      );

      const lock = Effect.fn("ClanAccess.lock")(function* (id: AccountId) {
        const before = yield* find(id);
        if (Option.isNone(before)) return before;
        const { clanId } = before.value;
        yield* queries.lockClan(clanId);
        // They can have lost it while we waited.
        return Option.filter(yield* find(id), (now) => now.clanId === clanId);
      });

      return ClanAccess.of({ find, lock, lockClan: queries.lockClan });
    }),
  );
}
