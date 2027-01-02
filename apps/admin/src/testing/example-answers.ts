import { accountIdOf } from "./rows.ts";

export const account = (username: string, more: object = {}) => ({
  id: accountIdOf(username),
  username,
  accountType: 0,
  clanName: "The Pax",
  clanRank: 100,
  clanIcon: 1,
  clanTitle: "Captain",
  groupName: null,
  bannedName: null,
  isResyncQueued: false,
  isLogQuiet: false,
  perks: [],
  support: null,
  createdAt: "2026-01-01 12:00:00",
  updatedAt: "1969-12-31 12:00:00",
  wantedName: null,
  ...more,
});

const levelUp = (id: string, level: number, createdAt: string) => ({
  id,
  type: "level_up",
  data: { name: "Attack", level },
  createdAt,
});

export const example = account("Example");

export const nameClaim = (username: string, name: string, more = {}) => ({
  accountId: accountIdOf(username),
  username,
  accountType: 1,
  updatedAt: "1969-12-31 23:00:00",
  wantedName: {
    name,
    holder: {
      username: name,
      updatedAt: "1969-01-01 12:00:00",
      idleDays: 364,
      isStale: true,
    },
  },
  ...more,
});

export const clanPlayer = (username: string) => ({
  accountId: accountIdOf(username),
  username,
  bannedName: null,
  accountType: 0,
});

export const candidate = {
  ...clanPlayer("Ex Claimer"),
  clanName: "The Pax",
  createdAt: "1969-10-01 12:00:00",
  updatedAt: "1969-12-31 21:30:00",
  isGameOwner: true,
  isClanBlocked: false,
  memberCount: 5,
  owner: {
    ...clanPlayer("Ex Owner"),
    isGameOwner: true,
    claimedAt: "1969-12-01 12:00:00",
    createdAt: "1969-02-01 12:00:00",
    updatedAt: "1969-12-30 12:00:00",
  },
  owns: null,
  claim: { status: "pending", createdAt: "1969-12-31 21:30:00" },
};

const sentPage = {
  id: 1,
  clanId: 1,
  clanName: "The Pax",
  isClanBlocked: false,
  status: "pending",
  isChange: false,
  logo: null,
  banner: null,
  links: { discord: "https://discord.gg/example" },
  updatedAt: "1969-12-31 22:00:00",
  memberCount: 5,
  owner: { username: "Ex Owner", bannedName: null, accountType: 0 },
  staffCount: 1,
  sponsor: {
    username: "Ex Owner",
    bannedName: null,
    accountType: 0,
    isInClan: true,
    hasFreeClanPerks: false,
    patreonTier: "clan",
    isPatreonForThis: true,
  },
};

export const refusedProfile = {
  accountId: accountIdOf("Ex Refused"),
  username: "Ex Refused",
  sign: "skills_set_to_99",
  isOnHiscores: false,
  days: 2,
  isAllowed: false,
  lastRefusedAt: "1969-12-31 21:00:00",
};

const wrongItems = {
  accountId: accountIdOf("Example"),
  username: "Example",
  detectedAt: "1969-12-31T20:00:00.000Z",
};

export const ban = {
  accountId: accountIdOf("Ex Banned"),
  username: "Ex Banned",
  reason: "private_server",
  note: null,
  isAutomatic: true,
  createdAt: "1969-12-31 12:00:00",
  hiddenAs: null,
};

const activities = [
  levelUp("a3", 99, "1969-12-31 11:00:00"),
  levelUp("a2", 98, "1969-12-31 10:00:00"),
  levelUp("a1", 98, "1969-12-31 09:00:00"),
];

/** What the API says, with something of every kind that waits. */
export const exampleAnswers: Readonly<Record<string, unknown>> = {
  "/names": [nameClaim("Ex Iron", "Ex Old")],
  "/names/check": {
    hiscores: "known",
    claimant: { totalLevel: 2000, fit: "match" },
    holder: { totalLevel: 1000, fit: "mismatch" },
  },
  "/clan-owners": [candidate],
  "/clan-owners/list-blocked": [
    {
      clanId: 2,
      name: "Ex Clan",
      blockedAt: "1969-12-30 12:00:00",
      memberCount: 2,
    },
  ],
  "/clan-owners/list-given": [
    {
      clanId: 3,
      name: "Ex Given",
      givenAt: "1969-12-30 12:00:00",
      owner: clanPlayer("Ex Patient"),
      memberCount: 1,
    },
  ],
  "/clan-owners/list-nameless": [
    {
      clanId: 4,
      name: "Ex Free",
      lostAt: "1969-12-30 12:00:00",
      isBlocked: false,
      owner: clanPlayer("Ex Nameless"),
      isNameFree: true,
    },
    {
      clanId: 5,
      name: "Ex Taken",
      lostAt: "1969-12-29 12:00:00",
      isBlocked: false,
      owner: null,
      isNameFree: false,
    },
  ],
  "/clan-owners/find": {
    clanId: 1,
    name: "The Pax",
    owner: candidate.owner,
    isGivenByTime: false,
    staff: [clanPlayer("Ex Staff")],
    blockedAt: null,
    listedAt: "1969-12-30 12:00:00",
    candidates: [candidate],
  },
  "/clan-owners/check": {
    isKnownPlayer: true,
    agree: 2,
    disagree: 1,
    silent: 1,
    silentStaff: 1,
    otherOwners: ["Ex Owner"],
    named: [{ name: "ex owner", members: 1 }],
    clanId: 1,
    renamedFrom: null,
    isNameInUse: false,
  },
  "/clan-pages": [sentPage],
  "/bans": [ban],
  "/bans/refused": [refusedProfile],
  "/discrepancies": [{ ...wrongItems, itemCount: 2, otherItemIds: [4151] }],
  "/discrepancies/find": {
    ...wrongItems,
    items: [
      { itemId: 4151, storedQuantity: 1, announcedAt: null },
      { itemId: 11920, storedQuantity: 1, announcedAt: null },
    ],
    inputItemCount: 1,
    storedItemCount: 2,
    hasAccount: true,
    falseActivities: 1,
  },
  "/discrepancies/reconcile": {
    itemsRemoved: 2,
    activitiesRemoved: 1,
  },
  "/duplicates/search": {
    found: [
      {
        accountId: accountIdOf("Example"),
        username: "Example",
        bannedName: null,
        accountType: 0,
        extra: [levelUp("a2", 98, "1969-12-31 10:00:00")],
        latestAt: "1969-12-31 10:00:00",
      },
    ],
    looked: 5,
    total: 5,
    next: null,
  },
  "/duplicates/list": activities,
  "/accounts/find": example,
  "/accounts/search": [example, account("Ex Iron", { accountType: 1 })],
  "/activities/list": {
    activities,
    counts: [{ type: "level_up", count: 3 }],
  },
  "/activities/list-channels": [
    {
      channelId: "1001",
      via: ["player"],
      channelName: "drops",
      guildName: "Example server",
    },
  ],
  "/activities/resend": {
    channels: [{ channelId: "1001", activityCount: 1, messagesSent: 1 }],
    activitiesNotFound: 0,
  },
  "/items/list": [
    { id: 4151, quantity: 1, loggedAt: "1969-12-30 12:00:00" },
    { id: 11920, quantity: 1, loggedAt: "1969-12-29 12:00:00" },
  ],
  "/clans/search": [{ name: "The Pax", memberCount: 5 }],
  "/clans/list-members": [
    {
      username: "Example",
      accountType: 0,
      perks: null,
      clanRank: 126,
      clanIcon: 1,
      clanTitle: "Owner",
      updatedAt: "1969-12-31 12:00:00",
    },
  ],
  "/competitions/list": [
    {
      id: 1,
      title: "Ex Race",
      status: "running",
      startsAt: "1969-12-30 12:00:00",
      endsAt: "1970-01-05 12:00:00",
      playerCount: 5,
      maker: { username: "Ex Staff", bannedName: null, accountType: 0 },
    },
  ],
  "/api-keys": [
    {
      id: "1",
      name: "Example app",
      tier: "standard",
      isActive: true,
      createdAt: "1969-12-01 12:00:00",
    },
    {
      id: "2",
      name: "A partner",
      tier: "partner",
      isActive: false,
      createdAt: "1969-11-01 12:00:00",
    },
  ],
  "/api-keys/create": { key: "rp_example" },
  "/simulator/defaults": { channelId: "1" },
  "/simulator/send": { sent: 1 },
};
