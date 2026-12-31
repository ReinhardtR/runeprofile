import { Effect, Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../api/api.ts";
import { ClanPages } from "./clan-pages.ts";

export const ClanPagesHttp = HttpApiBuilder.group(
  Api,
  "clanPages",
  Effect.fnUntraced(function* (handlers) {
    const clanPages = yield* ClanPages;
    return handlers.handleAll({
      list: () => clanPages.list,
      approve: ({ payload }) => clanPages.approve(payload),
      block: ({ payload }) => clanPages.block(payload.accountId),
      unblock: ({ payload }) => clanPages.unblock(payload.accountId),
    });
  }),
).pipe(Layer.provide(ClanPages.layer));
