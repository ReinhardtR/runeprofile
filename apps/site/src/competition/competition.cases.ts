import { Array, Layer } from "effect";
import { Router } from "effect/ui";
import { Case } from "effect/ui/testing";

import { ALL_SKILLS } from "@runeprofile/domain/competitions";

import { AppRoute } from "../routes.ts";
import {
  exampleCompetition,
  listedCompetition,
} from "../testing/example-site.ts";
import { BROKEN, queriesOn } from "../testing/fake-api.ts";
import { ClanCompetitions } from "./clan-competitions.ts";
import { CompetitionPage } from "./competition-page.ts";
import { GetCompetition, ListCompetitions } from "./queries.ts";

const LAST_PAGE = {
  nextCursor: null,
  prevCursor: null,
  hasMore: false,
  hasPrev: false,
};

const props = { route: AppRoute.Competition({ params: { id: "1" } }) };
const answering = (answer: unknown) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: "/competition/1" }),
    queriesOn(GetCompetition.layer, { "/competitions/1": answer }),
  );
const nobody = { total: 0, totalGained: 0, unknown: 0, players: [] };

export const CompetitionPageCases = Case.make(CompetitionPage, {
  planned: {
    props,
    layer: answering({ ...exampleCompetition, ...nobody, status: "planned" }),
  },
  withoutPlayers: {
    props,
    layer: answering({ ...exampleCompetition, ...nobody }),
  },
  manySkills: {
    props,
    layer: answering({
      ...exampleCompetition,
      status: "provisional",
      metrics: ALL_SKILLS,
      nextCursor: "next",
      hasMore: true,
      players: Array.makeBy(50, (i) => ({
        username: `WWWWWWWWWW${10 + i}`,
        profile: null,
        rank: i + 1,
        gained: 24_000_000,
        gains: ALL_SKILLS.map(() => 1_000_000),
        countedFrom: "2026-12-30T18:00:00.000Z",
        isConfirmed: i % 2 === 0,
      })),
    }),
  },
  broken: { props, layer: answering(BROKEN) },
});

const listing = (answer: unknown) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: "/clan/The%20Pax" }),
    queriesOn(ListCompetitions.layer, {
      "/clans/The%20Pax/competitions": answer,
    }),
  );
const clan = { name: "The Pax" };

export const ClanCompetitionsCases = Case.make(ClanCompetitions, {
  many: {
    props: clan,
    layer: listing({
      ...LAST_PAGE,
      competitions: Array.makeBy(10, (i) => ({
        ...listedCompetition,
        id: i + 1,
        // The same two each week.
        startsAt: `2026-12-${10 + (i >> 1)}T18:00:00.000Z`,
        title: i % 2 === 0 ? "Skill week" : "Boss week",
      })),
    }),
  },
  none: {
    props: clan,
    layer: listing({ ...LAST_PAGE, competitions: [] }),
  },
  broken: { props: clan, layer: listing(BROKEN) },
});
