import { Schema, Struct } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { HISCORE_LEADERBOARDS } from "@runeprofile/runescape/hiscores";

import { CachePolicy } from "../cache-policy.ts";
import { RateLimitPolicy } from "../rate-limit-policy.ts";
import { HiscoresError, withCode } from "./errors.ts";
import { Username } from "./players.ts";

export const Leaderboard = Schema.Literals(Struct.keys(HISCORE_LEADERBOARDS));
export type Leaderboard = typeof Leaderboard.Type;

/** How many players can be looked up at once. */
export const MAX_LOOKED_UP = 10;

/** We pass it on as it is, so it can have more. */
const Hiscores = Schema.Struct({
  skills: Schema.Array(
    Schema.Struct({
      id: Schema.Finite,
      name: Schema.String,
      rank: Schema.Finite,
      level: Schema.Finite,
      xp: Schema.Finite,
    }),
  ),
  activities: Schema.Array(
    Schema.Struct({
      id: Schema.Finite,
      name: Schema.String,
      rank: Schema.Finite,
      score: Schema.Finite,
    }),
  ),
});

export class HiscoresGroup extends HttpApiGroup.make("hiscores").add(
  HttpApiEndpoint.get("get", "/hiscores/:leaderboard/:username", {
    params: { leaderboard: Leaderboard, username: Username },
    success: Hiscores,
    error: withCode(HiscoresError),
  })
    .annotate(CachePolicy, { cache: "hiscores", control: "max-age=300" })
    .annotate(RateLimitPolicy, "hiscores"),
  HttpApiEndpoint.post("batch", "/hiscores/batch", {
    payload: Schema.Struct({
      usernames: Schema.Array(Username).check(
        Schema.isMinLength(1),
        Schema.isMaxLength(MAX_LOOKED_UP),
      ),
      leaderboard: Leaderboard,
    }),
    /** By username. Null when we couldn't get it. */
    success: Schema.Record(Schema.String, Schema.NullOr(Hiscores)),
  }).annotate(RateLimitPolicy, "hiscores"),
) {}
