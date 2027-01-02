import { Effect, Option, Schema } from "effect";

import { Kv } from "../platform/kv.ts";

/**
 * How many players to look up on the hiscores each minute. Checks are off
 * without it. In KV, so it can be changed or stopped without a deploy:
 * `wrangler kv key put --binding KV hiscore-checks-per-minute 60`
 */
export const PER_MINUTE_KEY = "hiscore-checks-per-minute";
const MAX_PER_MINUTE = 240;
const PerMinute = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

/** None when they are off. */
export const make = Effect.map(Kv, (kv) =>
  kv
    .get(PER_MINUTE_KEY, PerMinute)
    .pipe(
      Effect.map(
        Option.map((perMinute) => Math.min(perMinute, MAX_PER_MINUTE)),
      ),
    ),
);
