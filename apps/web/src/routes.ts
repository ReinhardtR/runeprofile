import { Schema } from "effect";
import { Route } from "effect/ui";

import { clanSearch } from "./clan/search.ts";
import { groupSearch } from "./group/search.ts";
import { profileSearch } from "./profile/search.ts";
import { progressSearch } from "./progress/search.ts";
import { textSearch } from "./search/search.ts";

const username = Schema.String;
const name = Schema.String;
const id = Schema.String;

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Guide: Route.make("/info/guide"),
  DiscordBot: Route.make("/info/discord-bot"),
  Aliases: Route.make("/info/alias"),
  Terms: Route.make("/legal/terms"),
  Privacy: Route.make("/legal/privacy"),
  Customize: Route.make("/customize"),
  CustomizeClan: Route.make("/customize/clan"),
  ManageStaff: Route.make("/customize/clan/staff"),
  ManageClanPage: Route.make("/customize/clan/page"),
  ManageCompetitions: Route.make("/customize/competitions"),
  NewCompetition: Route.make("/customize/competitions/new"),
  ManageCompetition: Route.make("/customize/competitions/:id", {
    params: { id },
  }),
  Competition: Route.make("/competition/:id", { params: { id } }),
  SearchPlayers: Route.make("/search/players", { search: textSearch }),
  SearchClans: Route.make("/search/clans", { search: textSearch }),
  SearchGroups: Route.make("/search/groups", { search: textSearch }),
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

export const SearchRoute = AppRoute.subset([
  "SearchPlayers",
  "SearchClans",
  "SearchGroups",
]);
export const ProfileRoute = AppRoute.subset(["Profile"]);
export const ProgressRoute = AppRoute.subset(["Progress"]);
export const ClanRoute = AppRoute.subset(["Clan"]);
export const CompetitionRoute = AppRoute.subset(["Competition"]);
/** The tabs of who runs a clan. */
export const ManageClanRoute = AppRoute.subset([
  "CustomizeClan",
  "ManageStaff",
  "ManageCompetitions",
  "ManageClanPage",
]);
export const ManageCompetitionRoute = AppRoute.subset(["ManageCompetition"]);
export const GroupRoute = AppRoute.subset(["Group"]);
