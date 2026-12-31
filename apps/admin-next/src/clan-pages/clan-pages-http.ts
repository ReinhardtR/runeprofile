import { Effect, Layer } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";

import { Api } from "../api/api.ts";
import { Env } from "../platform/env.ts";
import { ClanPages } from "./clan-pages.ts";

export const ClanPagesHttp = HttpApiBuilder.group(
  Api,
  "clanPages",
  Effect.fnUntraced(function* (handlers) {
    const clanPages = yield* ClanPages;
    const { BUCKET } = yield* Env;
    return handlers.handleAll({
      list: () => clanPages.list,

      // From an address of ours, so the browser may load from no other site.
      image: Effect.fnUntraced(function* ({ params: { file } }) {
        const image = yield* Effect.promise(() =>
          BUCKET.get(`clan-images/${file}`),
        );
        if (image === null) return yield* new HttpApiError.NotFound();
        const bytes = yield* Effect.promise(() => image.arrayBuffer());
        return HttpServerResponse.uint8Array(new Uint8Array(bytes), {
          contentType: file.endsWith(".png") ? "image/png" : "image/jpeg",
          // Another image has another name.
          headers: { "cache-control": "private, max-age=3600" },
        });
      }),

      approve: ({ payload }) => clanPages.approve(payload),
      block: ({ payload }) => clanPages.block(payload.accountId),
      unblock: ({ payload }) => clanPages.unblock(payload.accountId),
    });
  }),
).pipe(Layer.provide(ClanPages.layer));
