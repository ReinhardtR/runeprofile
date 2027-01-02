import { Schema, Struct } from "effect";

import { FEED_FILTERS } from "./feed-filters.ts";

export const ClanTab = Schema.Literals(["members", "competitions"]);

/** What is left out is the default: all of the clan's activity. */
export const clanSearch = {
  tab: Schema.optional(ClanTab),
  activity: Schema.optional(Schema.Literals(Struct.keys(FEED_FILTERS))),
};
