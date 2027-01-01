import { Array, Layer, Struct } from "effect";
import { Router } from "effect/ui";
import { Case } from "effect/ui/testing";

import type { Competitor } from "@runeprofile/contract/site/competitions";
import { accountTypeOf } from "@runeprofile/domain/account";
import { ALL_SKILLS } from "@runeprofile/domain/competitions";

import { GetClanMembers, GetMembersWithoutProfile } from "../clan/queries.ts";
import { AppRoute } from "../routes.ts";
import {
  LAST_PAGE,
  exampleCompetition,
  exampleSite,
  listedCompetition,
} from "../testing/example-site.ts";
import { BROKEN, pageOn, queriesOn } from "../testing/fake-api.ts";
import { ClanCompetitions } from "./clan-competitions.ts";
import { CompetitionPage } from "./competition-page.ts";
import { CompetitionStrip } from "./competition-strip.ts";
import { Participants } from "./participants.ts";
import { GetCompetition, ListCompetitions } from "./queries.ts";

const props = { route: AppRoute.Competition({ params: { id: "1" } }) };
const answering = (answer: unknown, clan: object = exampleSite) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: "/competition/1" }),
    pageOn(GetCompetition.layer, { ...clan, "/competitions/1": answer }),
  );
const nobody = { total: 0, totalGained: 0, unknown: 0, players: [] };

/** As wide as a name can be. */
const LONGEST = "WWWWWWWWWW";

const playerOf = (
  i: number,
  gained: number | null,
  metrics: ReadonlyArray<string>,
): Competitor => ({
  username: `${LONGEST}${10 + i}`,
  profile:
    i % 2 === 0 ? { accountType: accountTypeOf(i % 7), perks: null } : null,
  rank: gained === null || gained === 0 ? null : i + 1,
  gained,
  gains: metrics.map(() => gained),
  countedFrom: i % 3 === 0 ? "2026-12-30T18:00:00.000Z" : null,
  isConfirmed: i % 2 === 0,
});
const withPlayers = (
  players: ReadonlyArray<Competitor>,
  rest: Partial<Omit<typeof exampleCompetition, "players">> = {},
) => ({
  ...exampleCompetition,
  total: players.length,
  ...rest,
  players,
});
const [first] = exampleCompetition.players;

export const CompetitionPageCases = Case.make(CompetitionPage, {
  planned: {
    props,
    layer: answering({ ...exampleCompetition, ...nobody, status: "planned" }),
  },
  plannedWithBrokenClan: {
    props,
    layer: answering(
      { ...exampleCompetition, ...nobody, status: "planned" },
      { "/clans/The%20Pax/members": BROKEN },
    ),
  },
  withoutPlayers: {
    props,
    layer: answering({ ...exampleCompetition, ...nobody }),
  },
  onePlayer: {
    props,
    layer: answering(withPlayers(first ? [first] : [])),
  },
  nobodyGained: {
    props,
    layer: answering(
      withPlayers(
        Array.makeBy(4, (i) =>
          playerOf(i, i === 3 ? null : 0, exampleCompetition.metrics),
        ),
        { totalGained: 0 },
      ),
    ),
  },
  everyoneTheSame: {
    props,
    layer: answering({
      ...withPlayers(
        Array.makeBy(6, (i) =>
          Struct.assign(playerOf(i, 1_000, exampleCompetition.metrics), {
            rank: 1,
          }),
        ),
      ),
      status: "final",
    }),
  },
  manySkills: {
    props,
    layer: answering({
      ...withPlayers(
        Array.makeBy(50, (i) => playerOf(i, 24_000_000, ALL_SKILLS)),
        { total: 500 },
      ),
      status: "provisional",
      metrics: ALL_SKILLS,
      title: LONGEST.repeat(4),
      nextCursor: "next",
      hasMore: true,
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
const longest = {
  ...listedCompetition,
  title: LONGEST.repeat(4),
  metrics: ALL_SKILLS,
  leaders: Array.makeBy(3, (i) => playerOf(i, 24_000_000, [])),
};

export const ClanCompetitionsCases = Case.make(ClanCompetitions, {
  many: {
    props: clan,
    layer: listing({
      ...LAST_PAGE,
      nextCursor: "next",
      hasMore: true,
      open: [
        longest,
        { ...listedCompetition, id: 2, title: "Boss week", leaders: [] },
        { ...listedCompetition, id: 3, title: "Later", status: "planned" },
      ],
      ended: Array.makeBy(10, (i) => ({
        ...(i < 8 ? listedCompetition : longest),
        id: i + 4,
        status: i < 2 ? "provisional" : "final",
        // The same two each week.
        startsAt: `2026-12-${10 + (i >> 1)}T18:00:00.000Z`,
        title: i % 2 === 0 ? "Skill week" : "Boss week",
        ...(i === 5 && { leaders: [] }),
      })),
    }),
  },
  none: {
    props: clan,
    layer: listing({ ...LAST_PAGE, open: [], ended: [] }),
  },
  broken: { props: clan, layer: listing(BROKEN) },
});

const strip = Router.memory({ routes: AppRoute, url: "/clan/The%20Pax" });

export const CompetitionStripCases = Case.make(CompetitionStrip, {
  several: {
    props: {
      open: [
        longest,
        { ...listedCompetition, id: 2, title: "Boss week", leaders: [] },
      ],
    },
    layer: strip,
  },
  onlyPlanned: {
    props: { open: [{ ...listedCompetition, status: "planned" }] },
    layer: strip,
  },
});

const clanWith = (answers: Readonly<Record<string, unknown>>) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: "/competition/1" }),
    queriesOn(
      Layer.mergeAll(GetClanMembers.layer, GetMembersWithoutProfile.layer),
      answers,
    ),
  );
const [member] = exampleSite["/clans/The%20Pax/members"].members;

export const ParticipantsCases = Case.make(Participants, {
  many: {
    props: { clanName: "The Pax" },
    layer: clanWith({
      "/clans/The%20Pax/members": {
        members: Array.makeBy(250, (i) => ({
          ...member,
          username: `${LONGEST}${100 + i}`.slice(-12),
        })),
      },
      "/clans/The%20Pax/without-profile": {
        takenAt: "2026-12-30T10:00:00.000Z",
        members: Array.makeBy(250, (i) => ({
          name: `MMMMMMMMM${100 + i}`,
          icon: null,
          title: null,
        })),
      },
    }),
  },
  nobody: {
    props: { clanName: "The Pax" },
    layer: clanWith({
      "/clans/The%20Pax/members": { members: [] },
      "/clans/The%20Pax/without-profile": { takenAt: null, members: [] },
    }),
  },
  broken: { props: { clanName: "The Pax" }, layer: clanWith({}) },
});
