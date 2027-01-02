import { Struct } from "effect";

import type { Clan } from "@runeprofile/contract/site/clans";
import type {
  CompetitionPage,
  ListedCompetition,
} from "@runeprofile/contract/site/competitions";
import type { Group } from "@runeprofile/contract/site/groups";
import type { Progress } from "@runeprofile/contract/site/profiles";

import {
  examplePlayer,
  foundPlayer,
  repeatedActivities,
} from "./example-activities.ts";
import { exampleProfile } from "./example-profile.ts";

export const LAST_PAGE = {
  nextCursor: null,
  prevCursor: null,
  hasMore: false,
  hasPrev: false,
};
/** 1 Dec 2026 */
const DECEMBER = 20_788;

const progress: Progress = {
  ...examplePlayer,
  updatedAt: "2026-12-30 10:00:00",
  today: DECEMBER + 29,
  trackedSince: DECEMBER,
  skills: [{ name: "Attack", total: 100_000, gains: [[DECEMBER + 9, 10_000]] }],
  bosses: [],
  collectionLog: [{ day: DECEMBER + 9, isOld: false, itemIds: [13262] }],
  events: [],
};

const clan: typeof Clan.Type = {
  ...LAST_PAGE,
  name: "The Pax",
  total: 1,
  page: null,
  members: [
    {
      ...examplePlayer,
      clan: { name: "The Pax", rank: 126, icon: 126, title: "Owner" },
    },
  ],
};

const listed = { name: "The Pax", members: 30, active: 12 };

const group: Group = {
  name: "Example",
  members: [
    {
      ...examplePlayer,
      clan: null,
      defaultClogPage: null,
      createdAt: "2026-01-01 10:00:00",
      updatedAt: "2026-12-30 10:00:00",
      items: [{ id: 13262, name: "Abyssal orphan", quantity: 1 }],
    },
  ],
};

export const exampleCompetition = {
  ...LAST_PAGE,
  id: 1,
  title: "Example race",
  clanName: "The Pax",
  metrics: ["Attack", "Strength"],
  startsAt: "2026-12-28T18:00:00.000Z",
  endsAt: "2027-01-04T18:00:00.000Z",
  status: "running",
  total: 3,
  totalGained: 60_000,
  unknown: 1,
  players: [
    {
      username: "Example",
      profile: { accountType: examplePlayer.accountType, perks: null },
      rank: 1,
      gained: 50_000,
      gains: [20_000, 30_000],
      countedFrom: null,
      isConfirmed: false,
    },
    {
      username: "Ex Hiscores",
      profile: null,
      rank: 2,
      gained: 10_000,
      gains: [10_000, null],
      countedFrom: "2026-12-30T18:00:00.000Z",
      isConfirmed: false,
    },
    {
      username: "Ex Unknown",
      profile: null,
      rank: null,
      gained: null,
      gains: [null, null],
      countedFrom: null,
      isConfirmed: false,
    },
  ],
} satisfies CompetitionPage;
const { id, title, metrics, startsAt, endsAt, status } = exampleCompetition;
export const listedCompetition = {
  id,
  title,
  metrics,
  startsAt,
  endsAt,
  status,
  total: 3,
  leaders: exampleCompetition.players
    .slice(0, 2)
    .map(Struct.pick(["username", "profile", "rank", "gained"])),
} satisfies ListedCompetition;

const activities = repeatedActivities({ days: 2, perDay: 3 });

/** What the API answers for one player, their clan and their group. */
export const exampleSite = {
  "/metrics": { totalAccounts: 100, totalActivities: 1000 },
  "/metrics/event-leaderboards": { clog: [], purples: [], updatedAt: null },
  "/metrics/example-clan": { clan, moments: [] },
  "/profiles/Example": exampleProfile,
  "/profiles/Example/progress": progress,
  "/profiles/Example/activities": { ...LAST_PAGE, activities },
  "/profiles": [foundPlayer],
  "/search/clans-and-groups": {
    clans: [{ ...listed, isSupporter: true, logo: null }],
    groups: [{ name: "Example", members: 1 }],
  },
  "/search/supporting-clans": {
    clans: [{ ...listed, logo: null, banner: null }],
  },
  "/search/clan-list": {
    clans: [{ ...listed, name: "The Other Pax" }],
    nextPage: null,
  },
  "/clans/The%20Pax": clan,
  "/clans/The%20Pax/moments": { moments: [] },
  "/clans/The%20Pax/members": { members: clan.members },
  "/clans/The%20Pax/without-profile": {
    takenAt: "2026-12-30T10:00:00.000Z",
    members: [{ name: "Ex Newcomer", icon: 10, title: "Recruit" }],
  },
  "/clans/The%20Pax/activities": { ...LAST_PAGE, activities },
  "/clans/The%20Pax/competitions": {
    ...LAST_PAGE,
    open: [listedCompetition],
    ended: [],
  },
  "/competitions/1": exampleCompetition,
  "/groups/Example": group,
  "/groups/Example/activities": {
    activities,
    total: activities.length,
    page: 1,
    pageSize: 10,
  },
};
