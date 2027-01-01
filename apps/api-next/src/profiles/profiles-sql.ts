import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";

import { Timestamp, nullIfInvalid } from "@runeprofile/database";
import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { Activity, type ActivityType } from "@runeprofile/domain/activity";
import { BossRecords } from "@runeprofile/domain/boss-records";
import { SavedCombatAchievements } from "@runeprofile/domain/combat-achievements";
import { PerksOfSupport } from "@runeprofile/domain/perks";
import { SavedXp } from "@runeprofile/domain/player-state";
import { PLACEHOLDER_PREFIX } from "@runeprofile/runescape/usernames";

import { isNotBanned } from "../bans/bans-sql.ts";
import { isCalled } from "../clans/clan-access-sql.ts";
import { Month } from "../history/history-sql.ts";
import { startsWith } from "../search/starts-with.ts";
import { isSupporting, support } from "../supporters/supporters-sql.ts";
import { SavedClan, SavedItems, savedClan, savedItems } from "./player-sql.ts";

const Numbers = Schema.Array(Schema.Finite);

const player = { username: Schema.String, accountType: StoredAccountType };

const PlayerRow = Schema.Struct({
  ...player,
  gimGroupSize: Schema.NullOr(Schema.Finite),
  clan: SavedClan,
  groupName: Schema.NullOr(Schema.String),
  createdAt: Timestamp.Timestamp,
  updatedAt: Timestamp.Timestamp,
  /** By the number of the skill. */
  xp: Schema.NullOr(SavedXp),
  quests: Schema.Struct({ started: Numbers, finished: Numbers }),
  diaries: Schema.Struct({ tiers: Numbers, counts: Numbers }),
  combatAchievements: SavedCombatAchievements,
  items: SavedItems,
  records: BossRecords,
});
export interface PlayerRow extends Schema.Schema.Type<typeof PlayerRow> {}

const Recent = Schema.Array(
  Schema.Struct({
    createdAt: Schema.String,
    activity: nullIfInvalid(Activity),
  }),
);

const ProfileRow = Schema.Struct({
  ...PlayerRow.fields,
  defaultClogPage: Schema.NullOr(Schema.String),
  perks: PerksOfSupport,
  nameContested: Schema.Boolean,
  recentItems: Recent,
  recentActivities: Recent,
});
export interface ProfileRow extends Schema.Schema.Type<typeof ProfileRow> {}

const ProgressRow = Schema.Struct({
  ...player,
  perks: PerksOfSupport,
  createdAt: Timestamp.Timestamp,
  updatedAt: Timestamp.Timestamp,
  totalsDay: Schema.NullOr(Schema.String),
  xp: Schema.NullOr(SavedXp),
  killCounts: Schema.NullOr(BossRecords.fields.killCounts),
  highestKillCounts: Schema.NullOr(BossRecords.fields.killCounts),
  items: SavedItems,
  months: Schema.Array(Month),
  events: Schema.Array(
    Schema.Struct({ day: Schema.Finite, activity: nullIfInvalid(Activity) }),
  ),
});
export interface ProgressRow extends Schema.Schema.Type<typeof ProgressRow> {}

const AccountRow = Schema.Struct({
  isBanned: Schema.Boolean,
  account: Schema.NullOr(
    Schema.Struct({
      ...player,
      clanName: Schema.NullOr(Schema.String),
      clanRank: Schema.NullOr(Schema.Finite),
      isClanStaff: Schema.Boolean,
      createdAt: Schema.String,
      updatedAt: Schema.String,
    }),
  ),
});

/** New log items have a list of their own, and tasks are too many to show. */
const EVENT_TYPES: ReadonlyArray<ActivityType> = [
  "level_up",
  "xp_milestone",
  "maxed",
  "quest_completed",
  "achievement_diary_tier_completed",
  "combat_achievement_tier_reached",
  "pet_obtained",
  "valuable_drop",
  "kc_milestone",
];
/** Far above what any player has. */
const MAX_EVENTS = 5000;

const RECENT = 12;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const isNamed = (username: string) =>
    sql`lower(username) = ${username.toLowerCase()}`;

  const xp = sql`(select xp from player_skills where account_id = accounts.id)`;
  const quests = sql`coalesce(
    (
      select json_build_object('started', started, 'finished', finished)
      from player_quests where account_id = accounts.id
    ),
    '{"started":[],"finished":[]}'
  )`;
  const diaries = sql`coalesce(
    (
      select json_build_object('tiers', tiers, 'counts', counts)
      from player_diaries where account_id = accounts.id
    ),
    '{"tiers":[],"counts":[]}'
  )`;
  const combatAchievements = sql`json_build_object(
    'varps', (
      select varps from combat_achievement_varps where account_id = accounts.id
    ),
    'tiers', (
      select coalesce(json_agg(json_build_object(
        'id', tier.id, 'completedCount', completed_count
      ) order by tier.id), '[]')
      from combat_achievement_tiers tier where account_id = accounts.id
    )
  )`;
  const records = sql`coalesce(
    (
      select json_build_object(
        'killCounts', kill_counts, 'personalBests', personal_bests
      )
      from boss_records where account_id = accounts.id
    ),
    '{"killCounts":{},"personalBests":{}}'
  )`;
  const playerColumns = sql`
    username,
    account_type,
    gim_group_size,
    ${savedClan(sql)} as clan,
    group_name,
    created_at,
    updated_at,
    ${xp} as xp,
    ${quests} as quests,
    ${diaries} as diaries,
    ${combatAchievements} as combat_achievements,
    ${savedItems(sql)} as items,
    ${records} as records
  `;

  /** One player, with only these columns. */
  const findPlayer = <Fields extends Schema.Struct.Fields>(
    fields: Fields,
    columns: Statement.Fragment,
  ) =>
    flow(
      SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Schema.Struct(fields),
        execute: (username) => sql`
          select ${columns} from accounts where ${isNamed(username)}
        `,
      }),
      Effect.orDie,
    );

  const recent = (
    isShown: Statement.Fragment,
    /** For those of the same sync. */
    then: Statement.Fragment,
  ) => sql`(
    select coalesce(json_agg(json_build_object(
      'createdAt', created_at::text,
      'activity', json_build_object('type', type, 'data', data)
    ) order by created_at desc, ${then} desc), '[]')
    from (
      select id, type, data, created_at from activities
      where account_id = accounts.id and ${isShown}
      order by created_at desc, ${then} desc
      limit ${RECENT}
    ) recent
  )`;

  const findProfile = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        username: Schema.String,
        /** Someone who synced after this surely still has their name. */
        idleSince: Schema.DateTimeUtcFromString,
      }),
      Result: ProfileRow,
      execute: ({ username, idleSince }) => sql`
        select
          ${playerColumns},
          default_clog_page,
          ${support(sql)} as perks,
          updated_at <= ${idleSince}::timestamp and exists (
            select from accounts claimant
            where lower(claimant.pending_username) = lower(accounts.username)
              and claimant.updated_at > accounts.updated_at
          ) as name_contested,
          ${recent(sql`type = 'new_item_obtained'`, sql`id`)} as recent_items,
          ${recent(sql`type <> 'new_item_obtained'`, sql`type`)} as recent_activities
        from accounts where ${isNamed(username)}
      `,
    }),
    Effect.orDie,
  );

  const findProgress = findPlayer(
    ProgressRow.fields,
    sql`
      username,
      account_type,
      ${support(sql)} as perks,
      created_at,
      updated_at,
      totals_day::text,
      ${xp} as xp,
      (select kill_counts from boss_records where account_id = accounts.id),
      (
        select highest_kill_counts from boss_records
        where account_id = accounts.id
      ),
      ${savedItems(sql)} as items,
      (
        select coalesce(json_agg(json_build_object(
          'month', month, 'days', days, 'metrics', metrics, 'totals', totals
        ) order by month), '[]')
        from player_history where account_id = accounts.id
      ) as months,
      (
        select coalesce(json_agg(json_build_object(
          'day', created_at::date - date '1970-01-01',
          'activity', json_build_object('type', type, 'data', data)
        ) order by created_at desc, id desc), '[]')
        from (
          select id, type, data, created_at from activities
          where account_id = accounts.id and ${sql.in("type", EVENT_TYPES)}
          order by created_at desc, id desc
          limit ${MAX_EVENTS}
        ) event
      ) as events
    `,
  );

  /**
   * The first ones, and the first ones who support us. There are few of those,
   * so they are looked up apart.
   */
  const search = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ start: Schema.String, limit: Schema.Int }),
      Result: Schema.Struct({
        ...player,
        perks: PerksOfSupport,
        clan: SavedClan,
        xp: PlayerRow.fields.xp,
      }),
      execute: ({ start, limit }) => {
        const first = sql`
          ${startsWith(sql, sql`username`, start)}
            and not starts_with(username, ${PLACEHOLDER_PREFIX})
            and ${isNotBanned(sql)}
          order by lower(username) using ~<~
          limit ${limit}
        `;
        return sql`
          with found as (
            (
              select id from supporters join accounts on id = account_id
              where ${isSupporting(sql)} and ${first}
            )
            union
            (select id from accounts where ${first})
          )
          select
            username,
            account_type,
            ${support(sql)} as perks,
            ${savedClan(sql)} as clan,
            ${xp} as xp
          from found join accounts using (id)
          order by lower(username) using ~<~
        `;
      },
    }),
    Effect.orDie,
  );

  const findAccount = flow(
    SqlSchema.findOne({
      Request: AccountId,
      Result: AccountRow,
      execute: (id) => sql`
        select
          exists (select from bans where account_id = ${id}) as is_banned,
          (
            select json_build_object(
              'username', username,
              'accountType', account_type,
              'clanName', clan_name,
              'clanRank', clan_rank,
              'isClanStaff', exists (
                select from clan_staff join clans on clans.id = clan_id
                where account_id = accounts.id
                  and ${isCalled(sql, sql`clan_name`)}
                  and blocked_at is null
              ),
              'createdAt', created_at::text,
              'updatedAt', updated_at::text
            )
            from accounts where id = ${id}
          ) as account
      `,
    }),
    Effect.orDie,
  );

  const { fields } = PlayerRow;
  return {
    findProfile,
    findProgress,
    findAccount,
    search,
    findPlayer: findPlayer(fields, playerColumns),
    findSkills: findPlayer({ xp: fields.xp }, sql`${xp} as xp`),
    findQuests: findPlayer({ quests: fields.quests }, sql`${quests} as quests`),
    findDiaries: findPlayer(
      { diaries: fields.diaries },
      sql`${diaries} as diaries`,
    ),
    findCombatAchievements: findPlayer(
      {
        accountType: fields.accountType,
        gimGroupSize: fields.gimGroupSize,
        combatAchievements: fields.combatAchievements,
      },
      sql`
        account_type,
        gim_group_size,
        ${combatAchievements} as combat_achievements
      `,
    ),
    findCollectionLog: findPlayer(
      { items: fields.items, records: fields.records },
      sql`${savedItems(sql)} as items, ${records} as records`,
    ),
    findRecords: findPlayer(
      { records: fields.records },
      sql`${records} as records`,
    ),
  };
});
