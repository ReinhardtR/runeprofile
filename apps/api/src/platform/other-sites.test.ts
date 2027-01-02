import { assert, it } from "@effect/vitest";
import { Effect, Layer, Option, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";

import { OtherSites } from "./other-sites.ts";

/** What Cloudflare does without a time for a status that we name. */
const DEFAULT_SECONDS: Record<number, number> = { 200: 7200, 404: 180 };

/** A site that has nobody at first, behind the cache of Cloudflare. */
const cached = Effect.gen(function* () {
  const site = { status: 404 };
  const cache = new Map<string, number>();
  const client = HttpClient.make((request, url) =>
    Effect.gen(function* () {
      const init = yield* Effect.serviceOption(FetchHttpClient.RequestInit);
      const { cf }: RequestInit = Option.getOrElse(init, () => ({}));
      const status = cache.get(url.href) ?? site.status;
      const times = Object.entries(cf?.cacheTtlByStatus ?? {});
      const own = times.find(([range]) => {
        const [from = 0, to = from] = range.split("-").map(Number);
        return status >= from && status <= to;
      });
      if ((own?.[1] ?? DEFAULT_SECONDS[status] ?? 0) > 0) {
        cache.set(url.href, status);
      }
      return HttpClientResponse.fromWeb(request, Response.json({}, { status }));
    }),
  );
  const otherSites = yield* Effect.provide(
    OtherSites,
    OtherSites.layer.pipe(
      Layer.provide(Layer.succeed(HttpClient.HttpClient, client)),
    ),
  );
  const isThere = Effect.map(
    otherSites.get("https://example.com/someone", Schema.Unknown),
    Option.isSome,
  );
  return { site, isThere };
});

it.effect("someone who just appeared is found right away", () =>
  Effect.gen(function* () {
    const { site, isThere } = yield* cached;
    assert.isFalse(yield* isThere);
    site.status = 200;
    assert.isTrue(yield* isThere);
  }),
);

it.effect("an answer is kept, so one name can't flood a site", () =>
  Effect.gen(function* () {
    const { site, isThere } = yield* cached;
    site.status = 200;
    assert.isTrue(yield* isThere);
    site.status = 404;
    assert.isTrue(yield* isThere);
  }),
);
