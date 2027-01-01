import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { CachePolicy } from "../cache-policy.ts";
import { WholeNumberParam, isStorable } from "../paging.ts";
import { RateLimitPolicy } from "../rate-limit-policy.ts";

/** What a search gives at most, of each kind. */
export const MOST_FOUND = 20;

/** Of smaller clans, only a search finds the name. */
export const SMALLEST_LISTED = 5;

export const FoundGroup = Schema.Struct({
  name: Schema.String,
  /** How many have a profile. */
  members: Schema.Finite,
});
export interface FoundGroup extends Schema.Schema.Type<typeof FoundGroup> {}

export const ListedClan = Schema.Struct({
  ...FoundGroup.fields,
  /** How many of them came by in the last seven days. */
  active: Schema.Finite,
});
export interface ListedClan extends Schema.Schema.Type<typeof ListedClan> {}

export const FoundClan = Schema.Struct({
  ...ListedClan.fields,
  /** Whether someone who supports us made a page for it. */
  isSupporter: Schema.Boolean,
  logo: Schema.NullOr(Schema.String),
});
export interface FoundClan extends Schema.Schema.Type<typeof FoundClan> {}

export const SupportingClan = Schema.Struct({
  ...ListedClan.fields,
  logo: Schema.NullOr(Schema.String),
  banner: Schema.NullOr(Schema.String),
});
export interface SupportingClan extends Schema.Schema.Type<
  typeof SupportingClan
> {}

/** The search for players is one of theirs, so it never waits for this one. */
export class SearchGroup extends HttpApiGroup.make("search").add(
  HttpApiEndpoint.get("clansAndGroups", "/search/clans-and-groups", {
    query: { q: Schema.String.check(isStorable) },
    success: Schema.Struct({
      clans: Schema.Array(FoundClan),
      groups: Schema.Array(FoundGroup),
    }),
  })
    .annotate(RateLimitPolicy, "clanSearch")
    .annotate(CachePolicy, {
      cache: "clan-search",
      control: "public, max-age=30, s-maxage=60",
    }),
  HttpApiEndpoint.get("supportingClans", "/search/supporting-clans", {
    success: Schema.Struct({ clans: Schema.Array(SupportingClan) }),
  }).annotate(CachePolicy, {
    cache: "supporting-clans",
    control: "public, max-age=0, s-maxage=60",
  }),
  /** Without the ones that support us, which come first. */
  HttpApiEndpoint.get("clanList", "/search/clan-list", {
    query: {
      page: Schema.optionalKey(
        WholeNumberParam.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
      ),
    },
    success: Schema.Struct({
      clans: Schema.Array(ListedClan),
      nextPage: Schema.NullOr(Schema.Finite),
    }),
  }).annotate(CachePolicy, {
    cache: "clan-list",
    control: "public, max-age=0, s-maxage=600",
  }),
) {}
