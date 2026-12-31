import { Schema } from "effect";
import { Route } from "effect/ui";

import { clanSearch } from "./clan/search.ts";
import { groupSearch } from "./group/search.ts";
import { profileSearch } from "./profile/search.ts";
import { progressSearch } from "./progress/search.ts";

const username = Schema.String;
const name = Schema.String;

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Guide: Route.make("/info/guide"),
  DiscordBot: Route.make("/info/discord-bot"),
  Aliases: Route.make("/info/alias"),
  Terms: Route.make("/legal/terms"),
  Privacy: Route.make("/legal/privacy"),
  Customize: Route.make("/customize"),
  CustomizeClan: Route.make("/customize/clan"),
  Clan: Route.make("/clan/:name", { params: { name }, search: clanSearch }),
  Group: Route.make("/group/:name", { params: { name }, search: groupSearch }),
  Progress: Route.make("/:username/progress", {
    params: { username },
    search: progressSearch,
  }),
  Profile: Route.make("/:username", {
    params: { username },
    search: profileSearch,
  }),
  NotFound: Route.make("/*"),
});
export type AppRoute = typeof AppRoute.Type;

export const ProfileRoute = AppRoute.subset(["Profile"]);
export const ProgressRoute = AppRoute.subset(["Progress"]);
export const ClanRoute = AppRoute.subset(["Clan"]);
export const GroupRoute = AppRoute.subset(["Group"]);
