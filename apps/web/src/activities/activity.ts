import { Schema } from "effect";

import { Profile } from "@runeprofile/contract/site/profiles";

/** What every activity on the site has, whoever's page it is on. */
export const Activity = Profile.fields.recentActivities.value.pipe(
  Schema.toTaggedUnion("type"),
);
export type Activity = typeof Activity.Type;
