import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { ApiRpc } from "../platform/api-rpc.ts";
import * as ClanOwnersSql from "./clan-owners-sql.ts";

export const ClanOwnersHttp = HttpApiBuilder.group(
  Api,
  "clanOwners",
  Effect.fnUntraced(function* (handlers) {
    const queries = yield* ClanOwnersSql.make;
    const apiRpc = yield* ApiRpc;
    return handlers.handleAll({
      listClaims: () => queries.listClaims(),
      listBlocked: () => queries.listBlocked(),
      listGiven: () => queries.listGiven(),
      listNameless: () => queries.listNameless(),
      find: ({ payload: { name } }) =>
        Effect.map(
          Effect.all([queries.find(name), queries.listCandidates(name)]),
          ([clan, candidates]) => ({ ...clan, candidates }),
        ),
      check: ({ payload }) => apiRpc.checkClanOwner(payload),
      give: ({ payload }) => apiRpc.giveClan(payload),
      deny: ({ payload }) => apiRpc.denyClanClaim(payload),
      takeBack: ({ payload }) => apiRpc.takeClanBack(payload),
      giveNameBack: ({ payload }) => apiRpc.giveClanNameBack(payload),
      setBlocked: ({ payload }) => apiRpc.setClanBlocked(payload),
    });
  }),
);
