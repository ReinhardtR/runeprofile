import { Effect, Schema } from "effect";
import { Route } from "effect/ui";

import { ItemSort } from "./items/items-api.ts";

const text = Schema.String.pipe(
  Schema.withDecodingDefaultKey(Effect.succeed("")),
);
const page = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(
  Schema.withDecodingDefaultKey(Effect.succeed(1)),
);

/**
 * With names and never with account ids: addresses end up in the history of
 * the browser and in logs.
 */
const params = { username: Schema.NonEmptyString };

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Accounts: Route.make("/accounts", { search: { q: text } }),
  Activities: Route.make("/accounts/:username/activities", {
    params,
    search: { page },
  }),
  Items: Route.make("/accounts/:username/items", {
    params,
    search: {
      page,
      item: text,
      sort: ItemSort.pipe(
        Schema.withDecodingDefaultKey(Effect.succeed("id" as const)),
      ),
    },
  }),
  Bans: Route.make("/bans", { search: { q: text } }),
  Models: Route.make("/models", { search: { username: text } }),
  PendingNames: Route.make("/pending-names"),
  ClanPages: Route.make("/clan-pages"),
  ApiKeys: Route.make("/api-keys"),
  Duplicates: Route.make("/dup-activities"),
  Discrepancies: Route.make("/item-discrepancies"),
  Icons: Route.make("/icons", { search: { file: text } }),
  Simulator: Route.make("/discord-simulator"),
  NotFound: Route.make("/*"),
});
export type AppRoute = typeof AppRoute.Type;
