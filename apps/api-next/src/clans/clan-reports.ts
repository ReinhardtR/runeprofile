import { Context, Effect, Layer } from "effect";

import type { AccountId } from "@runeprofile/domain/account";

import * as ClanReportsSql from "./clan-reports-sql.ts";

interface ClanReport {
  /** Null for who has no clan, or doesn't share it. */
  readonly name: string | null;
  readonly joinedOn: string | null;
  readonly owner: string | null;
}

/** What a player's game says about their clan: who owns it, and since when. */
export class ClanReports extends Context.Service<
  ClanReports,
  {
    readonly save: (id: AccountId, clan: ClanReport) => Effect.Effect<void>;
  }
>()("runeprofile/ClanReports") {
  static readonly layer = Layer.effect(
    ClanReports,
    Effect.gen(function* () {
      const queries = yield* ClanReportsSql.make;

      const save = Effect.fn("ClanReports.save")(function* (
        accountId: AccountId,
        { name, joinedOn, owner }: ClanReport,
      ) {
        if (name === null) return yield* queries.forget(accountId);
        // Older plugins send neither.
        if (joinedOn === null && owner === null) return;
        yield* queries.save({
          accountId,
          clanName: name,
          joinedOn,
          ownerName: owner,
        });
      });

      return ClanReports.of({ save });
    }),
  );
}
