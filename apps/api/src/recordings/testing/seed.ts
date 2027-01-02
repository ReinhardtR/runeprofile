import { Effect } from "effect";
import { createHash } from "node:crypto";

import { insert } from "@runeprofile/database/testing";
import { SKILLS } from "@runeprofile/runescape/skills";

/** The time in every recording. */
export const NOW = new Date("2026-01-15T12:00:00Z");
export const ago = (days: number) =>
  new Date(NOW.getTime() - days * 86_400_000).toISOString();

export const sha = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");

const accountId = (name: string) => name.toLowerCase().padEnd(28, "0");
export const ID = {
  alice: accountId("alice"),
  bob: accountId("bob"),
  carol: accountId("carol"),
  dan: accountId("dan"),
  /** Not in the database yet. */
  erin: accountId("erin"),
};

export const token = (name: string) => sha(`token ${name}`);
export const LOGIN_LINK = token("link");
export const EXPIRED_LINK = token("expired");
export const LOGO = "10000000-0000-4000-8000-000000000001.png";
export const BANNER = "10000000-0000-4000-8000-000000000002.jpg";
export const uuid = (n: number) =>
  `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000` as const;

const PET_SNAKELING = 12921;
const TWISTED_BOW = 20997;

/**
 * Alice owns the clan The Pax and pays for its page. Bob is in it, and in her
 * group. Carol pays nothing. Dan stopped playing three days ago.
 */
export const seed = Effect.gen(function* () {
  const clan = { clanName: "The Pax", clanIcon: 1 };
  const times = (days: number) => ({
    createdAt: ago(100),
    updatedAt: ago(days),
  });
  yield* insert("accounts", [
    {
      ...clan,
      ...times(0.5),
      id: ID.alice,
      username: "Alice",
      accountType: 4,
      clanRank: 126,
      clanTitle: "Owner",
      groupName: "The Duo",
      gimGroupSize: 2,
      defaultClogPage: "Zulrah",
    },
    {
      ...clan,
      ...times(1),
      id: ID.bob,
      username: "Bob",
      accountType: 4,
      clanRank: 10,
      clanTitle: "Member",
      groupName: "The Duo",
    },
    { ...times(2), id: ID.carol, username: "Carol", accountType: 0 },
    { ...times(3), id: ID.dan, username: "Dan", accountType: 0 },
  ]);
  yield* insert("supporters", [
    {
      ...times(5),
      accountId: ID.alice,
      cosmetics: { nameEffect: "ember", backdrop: "arcane-circle" },
      patreonUserId: "patron-1",
      patreonTier: "clan",
    },
    {
      ...times(5),
      accountId: ID.bob,
      isEarlySupporter: true,
      patreonUserId: "patron-1",
      patreonTier: "clan",
    },
  ]);
  yield* insert("clans", {
    name: "The Pax",
    ownerId: ID.alice,
    claimedAt: ago(5),
    createdAt: ago(5),
  });
  yield* insert("clan_looks", {
    ...times(5),
    clanId: 1,
    status: "approved",
    approvedAt: ago(5),
    logo: LOGO,
    banner: BANNER,
    links: { discord: "https://discord.gg/pax" },
  });
  yield* insert("clan_sponsors", {
    clanId: 1,
    sponsorId: ID.alice,
    patreonUserId: "patron-1",
  });
  yield* insert("player_skills", [
    {
      accountId: ID.alice,
      xp: SKILLS.map((name) =>
        name === "Attack" ? 13_034_431 : name === "Slayer" ? 5_000_000 : -1,
      ),
    },
    { accountId: ID.bob, xp: [200_000_000] },
    { accountId: ID.carol, xp: [1_000_000] },
    { accountId: ID.dan, xp: [500_000] },
  ]);
  const day = (days: number) => Number(ago(days).slice(8, 10));
  yield* insert("player_history", {
    accountId: ID.alice,
    month: `${ago(4).slice(0, 7)}-01`,
    days: [day(4), day(4), day(2)],
    metrics: [1, 173, 1],
    totals: [12_900_000, 480, 13_000_000],
  });
  yield* insert("player_items", [
    {
      accountId: ID.alice,
      ids: [PET_SNAKELING, 12922],
      quantities: [1, 2],
      loggedAt: [ago(3), ago(20)],
    },
    {
      accountId: ID.bob,
      ids: [TWISTED_BOW],
      quantities: [1],
      loggedAt: [ago(2)],
    },
  ]);
  yield* insert("player_quests", {
    accountId: ID.alice,
    started: [10],
    finished: [6],
  });
  yield* insert("player_diaries", {
    accountId: ID.alice,
    tiers: [0, 1],
    counts: [10, 3],
  });
  yield* insert("combat_achievement_tiers", [
    { accountId: ID.alice, id: 1, completedCount: 2 },
  ]);
  yield* insert("combat_achievement_varps", [
    { accountId: ID.alice, varps: { "3116": 3 } },
  ]);
  yield* insert("boss_records", [
    {
      accountId: ID.alice,
      killCounts: { zulrah: 499, "hunter rumours": 12, "rude name": 5 },
      personalBests: { zulrah: 55.2, "nightmare 3 players": 900 },
      updatedAt: ago(1),
    },
    {
      // No kill counts from the plugin, so theirs come from the hiscores.
      accountId: ID.carol,
      killCounts: {},
      personalBests: {},
      highestKillCounts: { Zulrah: 490 },
      updatedAt: ago(1),
    },
  ]);

  const events: ReadonlyArray<
    readonly [account: string, days: number, type: string, data: object]
  > = [
    [ID.alice, 3, "new_item_obtained", { itemId: PET_SNAKELING }],
    [ID.alice, 3, "pet_obtained", { itemId: PET_SNAKELING, count: 1 }],
    [ID.bob, 2, "new_item_obtained", { itemId: TWISTED_BOW }],
    [ID.bob, 2, "valuable_drop", { itemId: TWISTED_BOW, value: 1_500_000_000 }],
    [ID.alice, 1, "level_up", { name: "Attack", level: 99 }],
  ];
  const activities = events.map(([account, days, type, data], i) => ({
    id: uuid(i + 1),
    accountId: account,
    type,
    data,
    createdAt: ago(days),
  }));
  yield* insert("activities", activities);
  yield* insert(
    "clan_activities",
    activities.map(({ id, type, createdAt }) => ({
      activityId: id,
      clanName: "the pax",
      activityType: type,
      createdAt,
    })),
  );

  const watch = (
    channelId: string,
    targetType: "clan" | "player",
    targetId: string,
  ) => ({ id: `${channelId} ${targetId}`, channelId, targetType, targetId });
  yield* insert("discord_watches", [
    watch("clan-channel", "clan", "the pax"),
    watch("player-channel", "player", ID.alice),
    watch("player-channel", "player", ID.carol),
    watch("closed-channel", "player", ID.carol),
  ]);
  yield* insert("discord_channel_settings", {
    channelId: "player-channel",
    settings: { version: 2, format: "embeds" },
  });

  yield* insert("api_keys", [
    { id: "key-1", keyHash: sha("standard-key"), name: "Standard" },
    { id: "key-2", keyHash: sha("partner-key"), name: "P", tier: "partner" },
    { id: "key-3", keyHash: sha("old-key"), name: "Old", active: false },
  ]);
  // For the clock of the database, which isn't ours.
  const later = "2100-01-01";
  yield* insert("profile_tokens", [
    ...[ID.alice, ID.bob, ID.carol, ID.dan].map((accountId) => ({
      tokenHash: sha(token(accountId)),
      kind: "session",
      accountId,
      expiresAt: later,
    })),
    {
      tokenHash: sha(LOGIN_LINK),
      kind: "link",
      accountId: ID.alice,
      expiresAt: later,
    },
    {
      tokenHash: sha(EXPIRED_LINK),
      kind: "link",
      accountId: ID.bob,
      expiresAt: ago(1),
    },
  ]);
});
