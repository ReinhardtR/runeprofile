import { relations, sql } from "drizzle-orm";
import * as t from "drizzle-orm/pg-core";

import {
  ActivityEvent,
  ActivityEventTypeValue,
  BanReason,
  ClanLinks,
  ClanPageStatus,
  Cosmetics,
  FakeSign,
  StoredDiscordChannelSettings,
  SupportTier,
} from "@runeprofile/runescape";

import { createdAt, lower, updatedAt } from "./helpers";

export const accounts = t.pgTable(
  "accounts",
  (t) => ({
    id: t.text().notNull().primaryKey(),
    username: t.text().notNull(),
    pendingUsername: t.text(),
    // The name in the game at the last sync, also while someone else still has
    // it here. Null until the first sync since we keep track of it.
    reportedName: t.text(),
    accountType: t.integer().notNull(),
    // Unused, `bans` took over. Can be dropped.
    banned: t.boolean().notNull().default(false),
    clanName: t.text(),
    clanRank: t.integer(),
    clanIcon: t.integer(),
    clanTitle: t.text(),
    groupName: t.text(),
    // gim_groupsize varbit; decides which combat achievements are exempt.
    // Null until a plugin version that reports it updates the profile.
    gimGroupSize: t.smallint(),
    defaultClogPage: t.text(),
    // Makes the next sync replace what's stored, also with lower numbers, without
    // logging activities. Items have their own switch: only a complete
    // collection log can replace those, which can take many syncs to arrive.
    forceResync: t.boolean().notNull().default(false),
    forceResyncItems: t.boolean().notNull().default(false),
    // The day the stored XP and kill counts are from. `updatedAt` can't tell:
    // it also changes when someone edits their profile. Null like above.
    totalsDay: t.date({ mode: "string" }),
    updatedAt,
    createdAt,
  }),
  (table) => [
    t.uniqueIndex("accounts_username_unique_index").on(lower(table.username)),
    // text_pattern_ops so prefix LIKE searches ('foo%') can range-scan the
    // btree; the unique index above can't serve LIKE under a non-C collation.
    t
      .index("accounts_username_pattern_index")
      .using("btree", sql`${lower(table.username)} text_pattern_ops`),
    t.index("accounts_pending_username_index").on(lower(table.pendingUsername)),
    t.index("accounts_clan_name_index").on(lower(table.clanName)),
    t
      .index("accounts_clan_name_pattern_index")
      .using("btree", sql`${lower(table.clanName)} text_pattern_ops`),
    t.index("accounts_group_name_index").on(lower(table.groupName)),
    t
      .index("accounts_clan_members_sorted_index")
      .on(lower(table.clanName), table.clanRank, lower(table.username)),
  ],
);
export const accountsRelations = relations(accounts, ({ many, one }) => ({
  achievementDiaryTiers: many(achievementDiaryTiers),
  playerDiaries: one(playerDiaries),
  combatAchievementTiers: many(combatAchievementTiers),
  combatAchievementVarps: one(combatAchievementVarps),
  bossRecords: one(bossRecords),
  items: many(items),
  playerItems: one(playerItems),
  quests: many(quests),
  playerQuests: one(playerQuests),
  skills: many(skills),
  playerSkills: one(playerSkills),
  hiscoreCheck: one(hiscoreChecks),
  activities: many(activities),
  supporter: one(supporters),
  clanPage: one(clanPages),
}));

const account = () => accounts.id;

export const achievementDiaryTiers = t.pgTable(
  "achievement_diary_tiers",
  {
    accountId: t.text().notNull().references(account),
    areaId: t.integer().notNull(),
    tier: t.integer().notNull(),
    completedCount: t.integer().notNull(),
  },
  (table) => [
    t.primaryKey({ columns: [table.accountId, table.areaId, table.tier] }),
  ],
);
export const achievementDiariesRelations = relations(
  achievementDiaryTiers,
  ({ one }) => ({
    account: one(accounts, {
      fields: [achievementDiaryTiers.accountId],
      references: [accounts.id],
    }),
  }),
);

/**
 * A player's achievement diaries in one row: `counts[i]` tasks are done of
 * `tiers[i]`, which is the area id * 10 + the tier. Not listed means none done.
 * Took over from `achievement_diary_tiers`, which has a row per tier. That one is
 * still written, so we can go back, but nothing reads it.
 */
export const playerDiaries = t.pgTable("player_diaries", {
  accountId: t
    .text()
    .notNull()
    .primaryKey()
    .references(account, { onDelete: "cascade" }),
  tiers: t.integer().array().notNull(),
  counts: t.integer().array().notNull(),
});
export const playerDiariesRelations = relations(playerDiaries, ({ one }) => ({
  account: one(accounts, {
    fields: [playerDiaries.accountId],
    references: [accounts.id],
  }),
}));

export const combatAchievementTiers = t.pgTable(
  "combat_achievement_tiers",
  {
    accountId: t.text().notNull().references(account),
    id: t.integer().notNull(),
    completedCount: t.integer().notNull(),
  },
  (table) => [t.primaryKey({ columns: [table.accountId, table.id] })],
);
export const combatAchievementTiersRelations = relations(
  combatAchievementTiers,
  ({ one }) => ({
    account: one(accounts, {
      fields: [combatAchievementTiers.accountId],
      references: [accounts.id],
    }),
  }),
);

export const combatAchievementVarps = t.pgTable("combat_achievement_varps", {
  accountId: t.text().notNull().primaryKey().references(account),
  varps: t.jsonb().notNull().$type<Record<string, number>>(),
});
export const combatAchievementVarpsRelations = relations(
  combatAchievementVarps,
  ({ one }) => ({
    account: one(accounts, {
      fields: [combatAchievementVarps.accountId],
      references: [accounts.id],
    }),
  }),
);

// Kill counts and personal bests the plugin reads from RuneLite's Chat
// Commands plugin (RS-profile config groups "killcount" / "personalbest").
// Keyed by Chat Commands' lowercase boss name; personal bests in seconds.
// Collection log pages map their lines to these keys (CollectionLogCounter).
export const bossRecords = t.pgTable("boss_records", {
  accountId: t.text().notNull().primaryKey().references(account),
  killCounts: t.jsonb().notNull().$type<Record<string, number>>(),
  personalBests: t.jsonb().notNull().$type<Record<string, number>>(),
  // Highest kill count seen per boss from any source, by hiscore name. KC
  // milestones are judged against it: `killCounts` can go down when a second
  // computer with older counts syncs. Null until the first check.
  highestKillCounts: t.jsonb().$type<Record<string, number>>(),
  updatedAt,
});
export const bossRecordsRelations = relations(bossRecords, ({ one }) => ({
  account: one(accounts, {
    fields: [bossRecords.accountId],
    references: [accounts.id],
  }),
}));

export const items = t.pgTable(
  "items",
  {
    accountId: t.text().notNull().references(account),
    id: t.integer().notNull(),
    quantity: t.integer().notNull(),
    createdAt,
  },
  (table) => [
    t.primaryKey({ columns: [table.accountId, table.id] }),
    // Item-first lookups (event leaderboards): the primary key leads with
    // account_id, so "who owns these items" otherwise walks all of it.
    t.index("items_id_index").on(table.id),
  ],
);
export const itemsRelations = relations(items, ({ one }) => ({
  account: one(accounts, {
    fields: [items.accountId],
    references: [accounts.id],
  }),
}));

/**
 * A player's collection log in one row, as three lists by item id: the i-th id,
 * quantity and first logged date belong together. Took over from `items`, which
 * has a row per item. That one is still written, so we can go back, and read for
 * players without a row here and by the admin app. Only write it with the
 * functions in `player-items.ts`.
 */
export const playerItems = t.pgTable(
  "player_items",
  {
    accountId: t
      .text()
      .notNull()
      .primaryKey()
      .references(account, { onDelete: "cascade" }),
    ids: t.integer().array().notNull(),
    quantities: t.integer().array().notNull(),
    loggedAt: t.timestamp({ mode: "string" }).array().notNull(),
  },
  (table) => [
    t.check(
      "player_items_same_length",
      sql`cardinality(${table.ids}) = cardinality(${table.quantities}) and cardinality(${table.ids}) = cardinality(${table.loggedAt})`,
    ),
  ],
);
export const playerItemsRelations = relations(playerItems, ({ one }) => ({
  account: one(accounts, {
    fields: [playerItems.accountId],
    references: [accounts.id],
  }),
}));

export const quests = t.pgTable(
  "quests",
  {
    accountId: t.text().notNull().references(account),
    id: t.integer().notNull(),
    state: t.integer().notNull(),
  },
  (table) => [t.primaryKey({ columns: [table.accountId, table.id] })],
);
export const questsRelations = relations(quests, ({ one }) => ({
  account: one(accounts, {
    fields: [quests.accountId],
    references: [accounts.id],
  }),
}));

/**
 * A player's quests in one row, by quest id. In neither list means not started.
 * Took over from `quests`, which has a row per quest. That one is still written,
 * so we can go back, but nothing reads it.
 */
export const playerQuests = t.pgTable("player_quests", {
  accountId: t
    .text()
    .notNull()
    .primaryKey()
    .references(account, { onDelete: "cascade" }),
  started: t.integer().array().notNull(),
  finished: t.integer().array().notNull(),
});
export const playerQuestsRelations = relations(playerQuests, ({ one }) => ({
  account: one(accounts, {
    fields: [playerQuests.accountId],
    references: [accounts.id],
  }),
}));

export const skills = t.pgTable(
  "skills",
  {
    accountId: t.text().notNull().references(account),
    name: t.text().notNull(),
    xp: t.integer().notNull(),
  },
  (table) => [t.primaryKey({ columns: [table.accountId, table.name] })],
);
export const skillsRelations = relations(skills, ({ one }) => ({
  account: one(accounts, {
    fields: [skills.accountId],
    references: [accounts.id],
  }),
}));

/**
 * A player's XP in one row. A skill's place in the list is its number in
 * `SKILL_METRICS` (@runeprofile/runescape), and -1 means there is no XP known.
 * Took over from `skills`, which has a row per skill. That one is still written,
 * so we can go back, but nothing reads it.
 */
export const playerSkills = t.pgTable("player_skills", {
  accountId: t
    .text()
    .notNull()
    .primaryKey()
    .references(account, { onDelete: "cascade" }),
  xp: t.integer().array().notNull(),
});
export const playerSkillsRelations = relations(playerSkills, ({ one }) => ({
  account: one(accounts, {
    fields: [playerSkills.accountId],
    references: [accounts.id],
  }),
}));

export const activities = t.pgTable(
  "activities",
  {
    id: t.text().notNull().primaryKey(),
    accountId: t.text().notNull().references(account),
    type: t.text().notNull().$type<ActivityEvent["type"]>(),
    data: t.json().notNull().$type<ActivityEvent["data"]>(),
    createdAt,
  },
  (table) => [
    t
      .index("activities_account_id_created_at_id_index")
      .on(table.accountId, table.createdAt, table.id),
    t
      .index("activities_account_id_type_created_at_index")
      .on(table.accountId, table.type, table.createdAt),
  ],
);
export const activitiesRelations = relations(activities, ({ one }) => ({
  account: one(accounts, {
    fields: [activities.accountId],
    references: [accounts.id],
  }),
}));

// This table is used to quickly query recent activities for all members of a clan without needing to join the accounts table.
export const clanActivities = t.pgTable(
  "clan_activities",
  {
    activityId: t
      .text()
      .notNull()
      .primaryKey()
      .references(() => activities.id, { onDelete: "cascade" }),
    clanName: t.text().notNull(), // Stored in lowercase for case-insensitive searching
    activityType: t.text().notNull().$type<ActivityEvent["type"]>(),
    createdAt,
  },
  (table) => [
    t
      .index("clan_activities_name_created_at_id_index")
      .on(table.clanName, table.createdAt, table.activityId),
    t
      .index("clan_activities_name_type_created_at_id_index")
      .on(
        table.clanName,
        table.activityType,
        table.createdAt,
        table.activityId,
      ),
  ],
);

// Discord-related tables
export const discordUsers = t.pgTable(
  "discord_users",
  {
    id: t.text().notNull().primaryKey(), // Discord user ID
    accountId: t.text().references(() => accounts.id), // Optional reference to main account
    rsn: t.text(), // Optional RuneScape username (for unregistered users only)
    createdAt,
  },
  (table) => [
    t.index("discord_users_account_id_index").on(table.accountId),
    t.index("discord_users_rsn_index").on(table.rsn),
  ],
);

export const discordUsersRelations = relations(discordUsers, ({ one }) => ({
  account: one(accounts, {
    fields: [discordUsers.accountId],
    references: [accounts.id],
  }),
}));

export const discordWatches = t.pgTable(
  "discord_watches",
  {
    id: t.text().notNull().primaryKey(),
    channelId: t.text().notNull(),
    targetType: t.text().notNull().$type<"clan" | "player">(),
    targetId: t.text().notNull(),
    createdAt,
  },
  (table) => [
    t
      .uniqueIndex("discord_watches_channel_target_unique_index")
      .on(table.channelId, table.targetType, table.targetId),
    t
      .index("discord_watches_target_index")
      .on(table.targetType, table.targetId),
    // Clan watches match on lower(target_id); without this the per-activity
    // watch lookup read ~1.6k index entries per row returned.
    t
      .index("discord_watches_target_type_lower_target_id_index")
      .on(table.targetType, sql`lower(${table.targetId})`),
  ],
);

export const discordWatchesRelations = relations(discordWatches, ({ one }) => ({
  // Only applicable for player watches
  targetAccount: one(accounts, {
    fields: [discordWatches.targetId],
    references: [accounts.id],
  }),
}));

export const discordChannelSettings = t.pgTable("discord_channel_settings", {
  channelId: t.text().notNull().primaryKey(),
  // Full per-channel settings document, validated against
  // DiscordChannelSettingsSchema (@runeprofile/runescape) on read/write.
  settings: t.jsonb().notNull().$type<StoredDiscordChannelSettings>(),
  updatedAt,
  createdAt,
});

/**
 * Players who support RuneProfile, or did. Support is active while there is a
 * Patreon tier, and forever for early supporters. The look stays saved when it
 * ends, so it comes back if they return.
 */
export const supporters = t.pgTable(
  "supporters",
  {
    accountId: t
      .text()
      .notNull()
      .primaryKey()
      .references(account, { onDelete: "cascade" }),
    cosmetics: t.jsonb().notNull().default({}).$type<Cosmetics>(),
    // Donated on Ko-fi before Patreon. Granted by hand in the admin app.
    isEarlySupporter: t.boolean().notNull().default(false),
    patreonUserId: t.text(),
    // Null when the connected Patreon has no active paid membership.
    patreonTier: t.text().$type<SupportTier>(),
    // A Patreon covers two profiles but only one clan page. True on the profile
    // whose clan page that is.
    hasPatreonClanPage: t.boolean().notNull().default(false),
    // Clan perks without a Patreon. Granted by hand in the admin app.
    hasFreeClanPerks: t.boolean().notNull().default(false),
    // May change the page of the clan they are in without being its owner. Also
    // granted in the admin app, and doesn't include the perks themselves.
    isClanEditor: t.boolean().notNull().default(false),
    updatedAt,
    createdAt,
  },
  (table) => [
    t.index("supporters_patreon_user_id_index").on(table.patreonUserId),
    t
      .uniqueIndex("supporters_patreon_clan_page_unique_index")
      .on(table.patreonUserId)
      .where(sql`${table.hasPatreonClanPage}`),
  ],
);
export const supportersRelations = relations(supporters, ({ one }) => ({
  account: one(accounts, {
    fields: [supporters.accountId],
    references: [accounts.id],
  }),
}));

/**
 * What a clan's owner or editor put on their clan's page. It only shows once an admin
 * approved it, and only while the account may still edit that clan's page and has
 * clan perks: see `getClanPage` in the API.
 */
export const clanPages = t.pgTable(
  "clan_pages",
  {
    accountId: t
      .text()
      .notNull()
      .primaryKey()
      .references(account, { onDelete: "cascade" }),
    clanName: t.text().notNull(),
    // Approval is for the clan, so later changes don't need it again. Blocked
    // means an admin turned it down or took it off, and the owner can't edit.
    status: t.text().notNull().default("pending").$type<ClanPageStatus>(),
    // File names in the bucket, under clan-images/.
    logo: t.text(),
    banner: t.text(),
    links: t.jsonb().notNull().default({}).$type<ClanLinks>(),
    updatedAt,
    createdAt,
  },
  (table) => [
    // A clan has one page, also when a former owner's profile is out of date.
    t
      .uniqueIndex("clan_pages_approved_clan_name_unique_index")
      .on(lower(table.clanName))
      .where(sql`${table.status} = 'approved'`),
  ],
);
export const clanPagesRelations = relations(clanPages, ({ one }) => ({
  account: one(accounts, {
    fields: [clanPages.accountId],
    references: [accounts.id],
  }),
}));

/**
 * Access to one profile's settings on the website: one-time links the plugin
 * asks for, and the browser sessions they turn into. Only hashes are stored.
 */
export const profileTokens = t.pgTable(
  "profile_tokens",
  {
    tokenHash: t.text().notNull().primaryKey(),
    kind: t.text().notNull().$type<"link" | "session">(),
    accountId: t.text().notNull().references(account, { onDelete: "cascade" }),
    expiresAt: t.timestamp({ mode: "string" }).notNull(),
    createdAt,
  },
  (table) => [
    t.index("profile_tokens_account_id_index").on(table.accountId),
    t.index("profile_tokens_expires_at_index").on(table.expiresAt),
  ],
);

/**
 * How a player's XP and kill counts changed over time. One row per month, with
 * only what changed: the i-th day, metric and total belong together. Day 0 is
 * everything that was known when the month began, so any date needs just the
 * last row up to it. Written once a day at most: see `finishLastDay` in the API.
 * A player's last day isn't in here until the next one begins: `player_skills`
 * and `boss_records` have it, and `accounts.totalsDay` says which day it is.
 */
export const playerHistory = t.pgTable(
  "player_history",
  {
    accountId: t.text().notNull().references(account, { onDelete: "cascade" }),
    /** The first day of it. */
    month: t.date({ mode: "string" }).notNull(),
    days: t.smallint().array().notNull(),
    /** See `getMetricTotals` in @runeprofile/runescape. */
    metrics: t.smallint().array().notNull(),
    totals: t.integer().array().notNull(),
  },
  (table) => [t.primaryKey({ columns: [table.accountId, table.month] })],
);

/**
 * When to look a player up on the hiscores: see `lib/hiscores` in the API. Only
 * players who need it have a row, the plugin takes care of the others.
 */
export const hiscoreChecks = t.pgTable(
  "hiscore_checks",
  {
    accountId: t
      .text()
      .notNull()
      .primaryKey()
      .references(account, { onDelete: "cascade" }),
    /** Null is not until they sync, or someone opens their profile. */
    nextCheckAt: t.timestamp({ mode: "string" }),
    /** The last time the hiscores had an answer, also when it was no use. */
    checkedAt: t.timestamp({ mode: "string" }),
    /** The last time that answer was about this player, for sure. */
    confirmedAt: t.timestamp({ mode: "string" }),
    /** The last time they had gained something. */
    gainedAt: t.timestamp({ mode: "string" }),
    /** How long the last wait between two checks was. */
    waitDays: t.smallint(),
    /** How often in a row they weren't on the hiscores. */
    misses: t.smallint().notNull().default(0),
    /**
     * The day of the last numbers from the plugin itself, when the hiscores
     * raised them since. Null when they are all from the plugin.
     */
    raisedFrom: t.date({ mode: "string" }),
    /** What the hiscores logged since then, to take back if it wasn't them. */
    activityIds: t.text().array().notNull().default([]),
  },
  (table) => [
    t
      .index("hiscore_checks_next_check_at_index")
      .on(table.nextCheckAt)
      .where(sql`${table.nextCheckAt} is not null`),
  ],
);
export const hiscoreChecksRelations = relations(hiscoreChecks, ({ one }) => ({
  account: one(accounts, {
    fields: [hiscoreChecks.accountId],
    references: [accounts.id],
  }),
}));

/** When a player got another name in the game: see `recordNameChange`. */
export const nameChanges = t.pgTable(
  "name_changes",
  {
    accountId: t.text().notNull().references(account, { onDelete: "cascade" }),
    oldName: t.text().notNull(),
    newName: t.text().notNull(),
    /** When we noticed, so the first sync after it. */
    changedAt: t.timestamp({ mode: "string" }).notNull().defaultNow(),
  },
  (table) => [t.primaryKey({ columns: [table.accountId, table.changedAt] })],
);

/**
 * What the game told each player about their clan, one row per clan name they
 * reported. The day they joined should stay the same when a clan is renamed, so
 * several members with the same day under two names point to a rename. One member
 * isn't enough: they can leave a clan and join another on the same day.
 */
export const clanReports = t.pgTable(
  "clan_reports",
  {
    accountId: t.text().notNull().references(account, { onDelete: "cascade" }),
    clanName: t.text().notNull(),
    joinedOn: t.date({ mode: "string" }),
    ownerName: t.text(),
    firstReportedAt: t.timestamp({ mode: "string" }).notNull().defaultNow(),
    /** At most a day behind the last sync, so not every sync writes here. */
    reportedAt: t.timestamp({ mode: "string" }).notNull().defaultNow(),
  },
  (table) => [t.primaryKey({ columns: [table.accountId, table.clanName] })],
);

/**
 * Accounts we refuse. No foreign key: a ban has to outlive the profile, or
 * deleting the profile would lift it.
 */
export const bans = t.pgTable("bans", {
  accountId: t.text().notNull().primaryKey(),
  /** The name when we banned them. A profile that is kept loses it. */
  username: t.text().notNull(),
  reason: t.text().$type<BanReason>().notNull(),
  note: t.text(),
  isAutomatic: t.boolean().notNull().default(false),
  createdAt,
});

/**
 * New profiles we didn't save because the data can't be from the real game. The
 * first good sync removes the row. If none comes, it turns into a ban.
 */
export const refusedProfiles = t.pgTable("refused_profiles", {
  accountId: t.text().notNull().primaryKey(),
  username: t.text().notNull(),
  /** Null when we didn't refuse them, but lifted their ban. */
  sign: t.text().$type<FakeSign>(),
  /** If the hiscores knew the name at any of the refused syncs. */
  isOnHiscores: t.boolean().notNull().default(false),
  /** On how many days we refused a sync. */
  days: t.integer().notNull().default(1),
  /** Set by an admin who saw that the player is real. */
  isAllowed: t.boolean().notNull().default(false),
  firstRefusedAt: t.timestamp({ mode: "string" }).notNull().defaultNow(),
  lastRefusedAt: t.timestamp({ mode: "string" }).notNull().defaultNow(),
});

// API key management
export const apiKeys = t.pgTable(
  "api_keys",
  {
    id: t.text().notNull().primaryKey(),
    keyHash: t.text().notNull(),
    name: t.text().notNull(),
    tier: t.text().notNull().default("standard"),
    active: t.boolean().notNull().default(true),
    createdAt,
  },
  (table) => [
    t.uniqueIndex("api_keys_key_hash_unique_index").on(table.keyHash),
  ],
);
