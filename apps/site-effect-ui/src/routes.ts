import { Schema } from "effect";
import { Route } from "effect/ui";

import { profileSearch } from "./profile/search.ts";

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Profile: Route.make("/:username", {
    params: { username: Schema.String },
    search: profileSearch,
  }),
  NotFound: Route.make("/*"),
});
export type AppRoute = typeof AppRoute.Type;

export const ProfileRoute = AppRoute.subset(["Profile"]);
export type ProfileRoute = typeof ProfileRoute.Type;
