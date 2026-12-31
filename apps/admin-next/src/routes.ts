import { Schema } from "effect";
import { Route } from "effect/ui";

/** What can wait on the front page, in the order that it is there. */
export const Queue = Schema.Literals([
  "names",
  "clan-pages",
  "refused",
  "items",
  "activities",
]);
export type Queue = typeof Queue.Type;

export const ItemOrder = Schema.Literals(["name", "quantity"]);

const text = Schema.optional(Schema.String);
const username = Schema.NonEmptyString;
const name = Schema.NonEmptyString;

/**
 * With names and never with account ids: addresses end up in the history of
 * the browser and in logs. What is left out of a search is the default.
 */
export const AppRoute = Route.union({
  Waiting: Route.make("/", {
    search: {
      show: Schema.optional(Queue),
      /** What is open next to the list, as `entryId` says it. */
      open: text,
      /** The double activities of all time, or only the recent ones. */
      since: Schema.optional(Schema.Literal("ever")),
    },
  }),
  Player: Route.make("/player/:username", {
    params: { username },
    search: {
      tab: Schema.optional(
        Schema.Literals(["items", "double", "clan", "model"]),
      ),
      page: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
      /** Of the activities. */
      type: text,
      /** Of the items. */
      item: text,
      sort: Schema.optional(ItemOrder),
    },
  }),
  Clan: Route.make("/clan/:name", { params: { name } }),
  Players: Route.make("/players", {
    search: {
      tab: Schema.optional(Schema.Literals(["refused", "clan-pages"])),
      q: text,
    },
  }),
  ApiKeys: Route.make("/api-keys"),
  Icons: Route.make("/icons", { search: { file: text } }),
  Models: Route.make("/models"),
  DiscordPreview: Route.make("/discord-preview", {
    search: { tab: Schema.optional(Schema.Literals(["manual", "presets"])) },
  }),
  NotFound: Route.make("/*"),
});
export type AppRoute = typeof AppRoute.Type;

export const PlayerRoute = AppRoute.subset(["Player"]);
export type PlayerRoute = typeof PlayerRoute.Type;
