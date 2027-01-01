import { Array, Layer } from "effect";
import { Component, Router } from "effect/ui";
import { Case } from "effect/ui/testing";

import { AppRoute } from "../routes.ts";
import { foundPlayer } from "../testing/example-activities.ts";
import { BROKEN, queriesOn } from "../testing/fake-api.ts";
import { PlayerSearch } from "./player-search.ts";
import {
  ListClans,
  ListSupportingClans,
  SearchClansAndGroups,
  SearchPlayers,
} from "./queries.ts";
import { SearchPage } from "./search-page.ts";

const answering = (answers: Readonly<Record<string, unknown>>) =>
  Layer.mergeAll(
    queriesOn(
      Layer.mergeAll(
        ListClans.layer,
        ListSupportingClans.layer,
        SearchClansAndGroups.layer,
        SearchPlayers.layer,
      ),
      answers,
    ),
    Router.memory({ routes: AppRoute, url: AppRoute.SearchClans.href() }),
  );

const clan = { name: "The Pax", members: 1, active: 0 };
const clans = Array.makeBy(20, (n) => ({ ...clan, name: `The Pax ${n}` }));
const browsing = { route: AppRoute.SearchClans({ search: {} }) };
const searching = { search: { q: "the" } };

const nothing = answering({
  "/profiles": [],
  "/search/clans-and-groups": { clans: [], groups: [] },
  "/search/supporting-clans": { clans: [] },
  "/search/clan-list": { clans: [], nextPage: null },
});
const broken = answering({
  "/profiles": BROKEN,
  "/search/clans-and-groups": BROKEN,
  "/search/supporting-clans": BROKEN,
  "/search/clan-list": BROKEN,
});

export const SearchPageCases = Case.make(
  SearchPage.pipe(Component.provide([PlayerSearch])),
  {
    clans: {
      props: browsing,
      layer: answering({
        "/search/supporting-clans": {
          clans: [
            { ...clan, logo: null, banner: null },
            { ...clan, name: "The Pax Logo", logo: "logo.png", banner: null },
            { ...clan, name: "Pax", logo: "logo.png", banner: "banner.jpg" },
          ],
        },
        "/search/clan-list": { clans, nextPage: 2 },
      }),
    },
    noClansYet: { props: browsing, layer: nothing },
    clansBroken: { props: browsing, layer: broken },
    foundMany: {
      props: { route: AppRoute.SearchClans(searching) },
      layer: answering({
        "/profiles": Array.makeBy(20, (n) => ({
          ...foundPlayer,
          username: `The ${n}`,
          perks: n > 3 ? null : foundPlayer.perks,
          clanName: n % 2 === 0 ? null : "The Pax",
          totalLevel: n % 3 === 0 ? null : 1500,
        })),
        "/search/clans-and-groups": {
          clans: clans.map((clan, n) => ({
            ...clan,
            isSupporter: n < 2,
            logo: n === 0 ? "logo.png" : null,
          })),
          groups: [{ name: "The Pax", members: 1 }],
        },
      }),
    },
    foundNothing: {
      props: { route: AppRoute.SearchGroups(searching) },
      layer: nothing,
    },
    searchBroken: {
      props: { route: AppRoute.SearchPlayers(searching) },
      layer: broken,
    },
  },
);
