import type { AppRoute } from "../routes.ts";

/** An address of each page, and something the server has to put on it. */
export const PAGES: Record<
  AppRoute["_tag"],
  readonly [url: string, text: string]
> = {
  Home: ["/", "The Fractured Archive"],
  Guide: ["/info/guide", "RuneLite"],
  DiscordBot: ["/info/discord-bot", "Discord"],
  Aliases: ["/info/alias", "alias"],
  Terms: ["/legal/terms", "Terms"],
  Privacy: ["/legal/privacy", "Privacy"],
  Customize: ["/customize", "Loading"],
  CustomizeClan: ["/customize/clan", "Loading"],
  ManageStaff: ["/customize/clan/staff", "Loading"],
  ManageClanPage: ["/customize/clan/page", "Loading"],
  ManageCompetitions: ["/customize/competitions", "Loading"],
  NewCompetition: ["/customize/competitions/new", "Loading"],
  ManageCompetition: ["/customize/competitions/1", "Loading"],
  Competition: ["/competition/1", "Example race"],
  SearchPlayers: ["/search/players", "Type a name"],
  SearchClans: ["/search/clans", "The Pax"],
  SearchGroups: ["/search/groups", "Type a name"],
  Clan: ["/clan/The%20Pax", "The Pax"],
  Group: ["/group/Example", "Activities"],
  Progress: ["/Example/progress", "Total level"],
  Profile: ["/Example", "Barrows Chests"],
  NotFound: ["/a/b/c", "not found"],
};
