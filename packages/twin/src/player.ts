import { Array, Effect, Order, Schema } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";

import {
  ACHIEVEMENT_DIARIES,
  COLLECTION_LOG_TABS,
  COMBAT_ACHIEVEMENT_VARPS,
  HARDCORE_MAIN_ACCOUNT_TYPE_ID,
  QUESTS,
  SKILLS,
  SKILL_METRICS,
  getKcMilestonePassed,
  getLevelXpThreshold,
  isPet,
} from "@runeprofile/runescape";

import type { Request } from "./side.ts";
import type { StandIn } from "./sites.ts";

const Counts = Schema.Record(Schema.String, Schema.Finite);

const Player = Schema.Struct({
  id: Schema.String,
  username: Schema.String,
  accountType: Schema.Finite,
  clanName: Schema.NullOr(Schema.String),
  clanRank: Schema.NullOr(Schema.Finite),
  clanIcon: Schema.NullOr(Schema.Finite),
  clanTitle: Schema.NullOr(Schema.String),
  groupName: Schema.NullOr(Schema.String),
  xp: Schema.Array(Schema.Finite),
  itemIds: Schema.Array(Schema.Finite),
  itemQuantities: Schema.Array(Schema.Finite),
  started: Schema.Array(Schema.Finite),
  finished: Schema.Array(Schema.Finite),
  tiers: Schema.Array(Schema.Finite),
  tierCounts: Schema.Array(Schema.Finite),
  varps: Counts,
  killCounts: Counts,
  personalBests: Counts,
});
export type Player = typeof Player.Type;

/**
 * Real players with all kinds of data, always the same ones. The condition is
 * about `a`, their row in `accounts`.
 */
export const find = Effect.fn("Player.find")(function* (
  condition: Statement.Fragment,
  count = 1,
) {
  const sql = yield* SqlClient.SqlClient;
  return yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: Player,
    execute: () => sql`
      select a.id, a.username, a.account_type, a.clan_name, a.clan_rank,
        a.clan_icon, a.clan_title, a.group_name, s.xp,
        i.ids as item_ids, i.quantities as item_quantities,
        q.started, q.finished, d.tiers, d.counts as tier_counts,
        c.varps, b.kill_counts, b.personal_bests
      from accounts a
      join player_skills s on s.account_id = a.id
      join player_items i on i.account_id = a.id
      join player_quests q on q.account_id = a.id
      join player_diaries d on d.account_id = a.id
      join combat_achievement_varps c on c.account_id = a.id
      join boss_records b on b.account_id = a.id
      where cardinality(i.ids) >= 20 and b.kill_counts ? 'zulrah'
        and a.pending_username is null
        and not exists (select 1 from bans where bans.account_id = a.id)
        and ${condition}
      order by a.id limit ${count}
    `,
  })(undefined);
});

/** Someone whose clan is watched by a channel on Discord. */
export const findWatched = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [player] = yield* find(sql`
    a.clan_rank < 100 and (
      select count(*) from discord_watches w
      where w.target_type = 'clan' and w.target_id = lower(a.clan_name)
    ) between 1 and 3
  `);
  return yield* Effect.fromNullishOr(player);
});

/** Someone nobody hears about. */
export const findQuiet = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [player] = yield* find(sql`
    a.account_type = 0 and a.clan_name is null and not exists (
      select 1 from discord_watches w where w.target_id = a.id
    )
  `);
  return yield* Effect.fromNullishOr(player);
});

/* ---------- what the plugin sends ---------- */

type Numbers = { readonly [key: string]: number };

/** What the plugin sends today. */
export interface Sync {
  readonly id: string;
  readonly username: string;
  readonly accountType: number;
  readonly hardcoreMain?: number;
  readonly clan?: {
    readonly name: string;
    readonly rank: number;
    readonly icon: number;
    readonly title: string;
    readonly joinedOn?: string;
    readonly owner?: string;
  };
  readonly eventSource?: string;
  readonly groupName?: string;
  readonly gimGroupSize?: number;
  readonly varps: Numbers;
  readonly varbits: Numbers;
  readonly items: Numbers;
  readonly itemDeltas?: Numbers;
  readonly quests: Numbers;
  readonly skills: Numbers;
  readonly killCounts?: Numbers;
  readonly personalBests?: Numbers;
}

const COUNTERS = COLLECTION_LOG_TABS.flatMap((tab) => tab.pages)
  .flatMap((page) => page.counters ?? [])
  .flatMap(({ keys, source }) =>
    keys?.[0] && source ? [{ key: keys[0], source }] : [],
  );

/** What someone's client sends when nothing changed since we last heard. */
export const syncOf = (player: Player): Sync => {
  const isHardcore = player.accountType === HARDCORE_MAIN_ACCOUNT_TYPE_ID;
  const variables = COUNTERS.flatMap(({ key, source }) => {
    const count = player.killCounts[key];
    return count === undefined ? [] : [{ source, count }];
  });
  const tiers = new Map(Array.zip(player.tiers, player.tierCounts));
  return {
    id: player.id,
    username: player.username,
    accountType: isHardcore ? 0 : player.accountType,
    hardcoreMain: isHardcore ? 1 : 0,
    ...(player.clanName !== null && {
      clan: {
        name: player.clanName,
        rank: player.clanRank ?? 0,
        icon: player.clanIcon ?? 0,
        title: player.clanTitle ?? "",
        joinedOn: "2026-01-02",
        owner: "Some Owner",
      },
    }),
    ...(player.groupName !== null && { groupName: player.groupName }),
    eventSource: "MANUAL",
    varps: {
      ...player.varps,
      ...Object.fromEntries(
        variables.flatMap(({ source, count }) =>
          "varp" in source ? [[source.varp, count]] : [],
        ),
      ),
    },
    varbits: Object.fromEntries([
      ...ACHIEVEMENT_DIARIES.flatMap((diary) =>
        diary.varbits.map((id, tier) => [
          id,
          tiers.get(diary.id * 10 + tier) ?? 0,
        ]),
      ),
      ...variables.flatMap(({ source, count }) =>
        "varbit" in source ? [[source.varbit, count]] : [],
      ),
    ]),
    items: Object.fromEntries(Array.zip(player.itemIds, player.itemQuantities)),
    quests: Object.fromEntries([
      ...player.started.map((id) => [id, 1]),
      ...player.finished.map((id) => [id, 2]),
    ]),
    skills: Object.fromEntries(
      SKILLS.map((name) => [
        name,
        Math.max(0, player.xp[(SKILL_METRICS[name] ?? 0) - 1] ?? 0),
      ]),
    ),
    killCounts: player.killCounts,
    personalBests: player.personalBests,
  };
};

const LEVELS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 99];
const ZULRAH = "zulrah";

/**
 * Someone who did a lot since: a level, a quest, a diary tier, a combat task,
 * an item, a pet, a milestone at a boss and a faster kill.
 */
export const withProgress = (sync: Sync): Sync => {
  const behind = Array.sortWith(
    Object.entries(sync.skills),
    ([, xp]) => xp,
    Order.Number,
  );
  const [skill = "", xp = 0] = behind[0] ?? [];
  const goal = LEVELS.find((level) => getLevelXpThreshold(level) > xp) ?? 99;

  const items = COLLECTION_LOG_TABS.flatMap((tab) => tab.pages)
    .flatMap((page) => page.items)
    .filter((id) => sync.items[id] === undefined);
  const item = items.find((id) => !isPet(id));
  const pet = items.find((id) => isPet(id));

  const quest = QUESTS.find(({ id }) => sync.quests[id] !== 2);
  const tier = ACHIEVEMENT_DIARIES.flatMap((diary) =>
    diary.varbits.map((varbit, i) => ({ varbit, tasks: diary.tiers[i] ?? 0 })),
  ).find(({ varbit, tasks }) => (sync.varbits[varbit] ?? 0) < tasks);

  const [varp = "", tasks = 0] =
    Object.entries(sync.varps).find(
      ([id, bits]) =>
        COMBAT_ACHIEVEMENT_VARPS.some((known) => String(known) === id) &&
        ~bits !== 0,
    ) ?? [];
  // The lowest task that isn't done yet.
  const task = ~tasks & (tasks + 1);

  const kills = sync.killCounts?.[ZULRAH] ?? 0;
  const milestone =
    Array.range(kills + 1, kills + 10_000).find(
      (count) => getKcMilestonePassed("Zulrah", kills, count) !== undefined,
    ) ?? kills + 1;

  const add = (id: number | undefined) => (id === undefined ? {} : { [id]: 1 });
  return {
    ...sync,
    skills: { ...sync.skills, [skill]: getLevelXpThreshold(goal) + 10 },
    items: { ...sync.items, ...add(item), ...add(pet) },
    quests: { ...sync.quests, ...(quest && { [quest.id]: 2 }) },
    varbits: { ...sync.varbits, ...(tier && { [tier.varbit]: tier.tasks }) },
    varps: { ...sync.varps, ...(varp !== "" && { [varp]: tasks | task }) },
    killCounts: { ...sync.killCounts, [ZULRAH]: milestone },
    personalBests: { ...sync.personalBests, [ZULRAH]: 40.2 },
  };
};

/** The same from a plugin of before it sent the client's variables. */
export const inOlderFormat = (sync: Sync) => {
  const {
    varps,
    varbits,
    hardcoreMain,
    clan,
    killCounts,
    personalBests,
    ...rest
  } = sync;
  return {
    ...rest,
    ...(clan && {
      clan: {
        name: clan.name,
        rank: clan.rank,
        icon: clan.icon,
        title: clan.title,
      },
    }),
    achievementDiaryTiers: ACHIEVEMENT_DIARIES.flatMap((diary) =>
      diary.varbits.map((id, tierIndex) => ({
        areaId: diary.id,
        tierIndex,
        completedCount: varbits[id] ?? 0,
      })),
    ),
    combatAchievementVarps: varps,
  };
};

/** And of before combat achievements were sent one by one. */
export const inOldestFormat = (sync: Sync) => {
  const { combatAchievementVarps: _, ...rest } = inOlderFormat(sync);
  return {
    ...rest,
    combatAchievementTiers: { 1: 30, 2: 40, 3: 20, 4: 5, 5: 0, 6: 0 },
  };
};

export const postRequest = (path: string, body: unknown): Request => ({
  method: "POST",
  path,
  headers: {
    "content-type": "application/json",
    "user-agent": "RuneLite/1.12.0",
  },
  body: JSON.stringify(body),
});

export const syncRequest = (sync: object) => postRequest("/profiles", sync);

/** 28 characters, like every account id. */
export const accountId = (name: string) => name.padEnd(28, "0");

/* ---------- the hiscores ---------- */

/** What the hiscores say of someone who is on them like this. */
export const onHiscores =
  (skills: Numbers, bosses: Numbers = {}): StandIn =>
  () => ({
    body: {
      skills: SKILLS.map((name, id) => ({
        id: id + 1,
        name,
        rank: 1000 + id,
        level: 50,
        xp: skills[name] ?? -1,
      })),
      activities: Object.entries(bosses).map(([name, score], id) => ({
        id,
        name,
        rank: 1000 + id,
        score,
      })),
    },
  });
