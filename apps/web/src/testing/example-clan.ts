import type {
  ClanCustomization,
  ClanSyncs,
} from "@runeprofile/contract/site/customize";

const rankOf = (rank: number, title: string) => ({ rank, icon: rank, title });
const [RECRUIT, CAPTAIN] = [rankOf(10, "Recruit"), rankOf(100, "Captain")];

/** What the owner of a clan gets, with one of staff. */
export const ownedClan = {
  username: "Example",
  clan: { name: "The Pax", canEdit: true },
  hasClanPerks: true,
  isCovered: true,
  sharedBy: null,
  elsewhere: null,
  management: {
    role: "owner" as const,
    isBlocked: false,
    canClaim: false,
    renamedFrom: null,
    claim: null,
    isNameInUse: false,
    staff: [{ username: "Ex Iron", isInClan: true }],
  },
  patreon: { tier: "clan", otherProfiles: [] },
  status: "approved" as const,
  page: { logo: null, banner: null, links: {} },
  waiting: null,
} satisfies ClanCustomization;

/** Before anyone claimed the clan. */
export const unclaimedClan = {
  ...ownedClan,
  clan: { name: "The Pax", canEdit: false },
  status: null,
  isCovered: false,
  management: {
    ...ownedClan.management,
    role: null,
    canClaim: true,
    staff: [],
  },
} satisfies ClanCustomization;

const sync = {
  by: "Example",
  takenAt: "2026-12-30T10:00:00.000Z",
  leavers: [],
  rankChanges: [],
};

/** One list that waits for a yes, and one of each kind before it. */
export const clanLists = {
  checking: null,
  waiting: {
    ...sync,
    id: 3,
    leavers: [{ username: "Ex Ultimate", before: CAPTAIN }],
    rankChanges: [{ username: "Ex Casual", before: RECRUIT, after: CAPTAIN }],
    renamed: ["Ex Maxed"],
    newNames: [{ before: "Ex Pure", now: "Ex Casual" }],
    listed: 44,
    notOnRuneProfile: 40,
  },
  history: [
    {
      ...sync,
      id: 2,
      leavers: [{ username: "Ex Pure", before: RECRUIT }],
      status: "applied",
      undoneAt: null,
    },
    { ...sync, id: 1, by: null, status: "dismissed", undoneAt: null },
  ],
} satisfies ClanSyncs;
