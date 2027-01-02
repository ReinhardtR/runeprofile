import { Schema, Struct } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountType } from "@runeprofile/domain/account";
import { ClanMoment } from "@runeprofile/domain/clan";
import { NamePerks } from "@runeprofile/domain/perks";

import { CachePolicy } from "../cache-policy.ts";
import { Clan } from "./clans.ts";

export const ExampleClan = Schema.Struct({
  clan: Schema.Struct(Struct.pick(Clan.fields, ["name", "total", "members"])),
  moments: Schema.Array(ClanMoment),
});

const EventLeaderboard = Schema.Array(
  Schema.Struct({
    username: Schema.String,
    accountType: AccountType,
    perks: Schema.NullOr(NamePerks),
    /** How many of the event's items they have. */
    obtained: Schema.Finite,
    /** How many purples, with doubles. */
    quantity: Schema.Finite,
    /** Of this board, in the order of the event. */
    items: Schema.Array(
      Schema.Struct({ id: Schema.Finite, quantity: Schema.Finite }),
    ),
  }),
);

export const EventLeaderboards = Schema.Struct({
  clog: EventLeaderboard,
  purples: EventLeaderboard,
  /** Null until they are counted for the first time. */
  updatedAt: Schema.NullOr(Schema.String),
});
export interface EventLeaderboards extends Schema.Schema.Type<
  typeof EventLeaderboards
> {}

/** For the frontpage. */
export class MetricsGroup extends HttpApiGroup.make("metrics").add(
  HttpApiEndpoint.get("get", "/metrics", {
    success: Schema.Struct({
      totalAccounts: Schema.Finite,
      totalActivities: Schema.Finite,
    }),
  }).annotate(CachePolicy, {
    cache: "metrics-v2",
    control: "public, max-age=3600, stale-while-revalidate=300",
  }),
  // An example doesn't have to be up to date.
  HttpApiEndpoint.get("exampleClan", "/metrics/example-clan", {
    success: ExampleClan,
  }).annotate(CachePolicy, {
    cache: "example-clan-v3",
    control: "public, max-age=3600, s-maxage=21600",
  }),
  // Ad blockers stop everything that starts with "/api/metrics/event".
  HttpApiEndpoint.get("eventLeaderboards", "/frontpage/leaderboards", {
    success: EventLeaderboards,
  }),
) {}
