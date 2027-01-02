import { Array } from "effect";
import { AsyncResult } from "effect/reactivity";

import type { ProfileSearchResult } from "@runeprofile/contract/site/profiles";
import type { FoundClan, FoundGroup } from "@runeprofile/contract/site/search";

import { AppRoute, type SearchRoute } from "../routes.ts";
import { type Found, foundIn } from "./found.ts";
import { type Row, clanRow, groupRow, playerRow } from "./rows.ts";

type Route = typeof SearchRoute.Type;

export interface Search {
  readonly props: { readonly route: Route };
  readonly queries: {
    readonly players: AsyncResult.AsyncResult<
      ReadonlyArray<ProfileSearchResult>,
      unknown
    >;
    readonly clansAndGroups: AsyncResult.AsyncResult<
      {
        readonly clans: ReadonlyArray<FoundClan>;
        readonly groups: ReadonlyArray<FoundGroup>;
      },
      unknown
    >;
  };
}

export const typedIn = ({ search }: Route) => (search.q ?? "").trim();

/** What each tab found, and the rows of the one that is open. */
export const resultsOf = ({ props: { route }, queries }: Search) => {
  const typed = typedIn(route);
  const { players, clansAndGroups } = queries;
  const found: Record<Route["_tag"], Found<Row>> = {
    SearchPlayers: foundIn(
      AsyncResult.map(players, Array.map(playerRow)),
      typed,
    ),
    SearchClans: foundIn(
      AsyncResult.map(clansAndGroups, ({ clans }) => clans.map(clanRow)),
      typed,
    ),
    SearchGroups: foundIn(
      AsyncResult.map(clansAndGroups, ({ groups }) => groups.map(groupRow)),
      typed,
    ),
  };
  const shown = found[route._tag];
  const { waiting } = route._tag === "SearchPlayers" ? players : clansAndGroups;
  return {
    found,
    rows: typed === "" || typeof shown === "string" ? [] : shown,
    isSearching: typed !== "" && waiting,
  };
};

/**
 * What Enter opens. Nothing for as long as the answer isn't there: what fits of
 * the last one can be someone else than who was typed. Unless it is exactly
 * that name, or someone went to it with the arrows.
 */
export const opensWithEnter = (
  search: Search,
  highlighted: string | null,
): AppRoute | undefined => {
  const { rows, isSearching } = resultsOf(search);
  const [first] = rows;
  const picked =
    rows.find(({ to }) => AppRoute.print(to) === highlighted) ?? first;
  const isSure =
    !isSearching ||
    picked !== first ||
    picked?.name.toLowerCase() === typedIn(search.props.route).toLowerCase();
  return isSure ? picked?.to : undefined;
};
