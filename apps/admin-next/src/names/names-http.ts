import { Array, Effect, Layer, Struct } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Accounts } from "../accounts/accounts.ts";
import { Api } from "../api/api.ts";
import { NAMES_PER_BATCH, type NameClaim } from "./names-api.ts";
import * as NamesSql from "./names-sql.ts";

export const NamesHttp = HttpApiBuilder.group(
  Api,
  "names",
  Effect.fnUntraced(function* (handlers) {
    const accounts = yield* Accounts;
    const queries = yield* NamesSql.make;

    const list = Effect.map(
      queries.list(),
      Array.map(({ accountId, username, name, holder }): NameClaim => ({
        accountId,
        username,
        wantedName: { name, holder },
      })),
    );

    return handlers.handleAll({
      list: () => list,
      giveStale: Effect.fnUntraced(function* () {
        const claims = Array.take(
          (yield* list).filter(({ wantedName }) => wantedName.holder?.isStale),
          NAMES_PER_BATCH,
        );
        // One by one, as a name that is given can also settle the next claim.
        const tried = yield* Effect.forEach(claims, (claim) =>
          accounts.giveName(claim).pipe(
            Effect.match({
              onSuccess: () => "",
              onFailure: Struct.get("message"),
            }),
            Effect.map((reason) => ({
              accountId: claim.accountId,
              username: claim.username,
              name: claim.wantedName.name,
              reason,
            })),
          ),
        );
        const waiting = new Set(
          (yield* list).map(({ accountId }) => accountId),
        );
        return {
          given: tried.filter(({ accountId }) => !waiting.has(accountId)),
          failed: tried.filter(({ accountId }) => waiting.has(accountId)),
        };
      }),
    });
  }),
).pipe(Layer.provide(Accounts.layer));
