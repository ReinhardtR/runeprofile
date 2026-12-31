import { Array, Effect, Option, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import { AccountId } from "@runeprofile/domain/account";
import {
  SavedXp,
  diaryTiersOf,
  knownSkillsOf,
  questsOf,
} from "@runeprofile/domain/player-state";
import { Progress } from "@runeprofile/domain/progress";
import { SKILL_METRICS } from "@runeprofile/runescape/history-metrics";
import { QuestState } from "@runeprofile/runescape/quests";

import { keepXpKnownAt } from "../players/xp-known-at-sql.ts";

const Numbers = Schema.Array(Schema.Finite);

/** Everything is null for who never had any of it. */
const ProgressRow = Schema.Struct({
  tiers: Schema.NullOr(Numbers),
  counts: Schema.NullOr(Numbers),
  combatTiers: Progress.fields.combatAchievementTiers,
  varps: Progress.fields.combatAchievementVarps,
  ids: Schema.NullOr(Numbers),
  quantities: Schema.NullOr(Numbers),
  started: Schema.NullOr(Numbers),
  finished: Schema.NullOr(Numbers),
  xp: Schema.NullOr(SavedXp),
});

const toItems = (row: {
  readonly ids: ReadonlyArray<number> | null;
  readonly quantities: ReadonlyArray<number> | null;
}): Progress["items"] =>
  Array.zipWith(row.ids ?? [], row.quantities ?? [], (id, quantity) => ({
    id,
    quantity,
  }));

const toProgress = (row: typeof ProgressRow.Type): Progress => ({
  achievementDiaryTiers: diaryTiersOf({
    tiers: row.tiers ?? [],
    counts: row.counts ?? [],
  }).map(({ areaId, tier, completedCount }) => ({
    areaId,
    tierIndex: tier,
    completedCount,
  })),
  combatAchievementTiers: row.combatTiers,
  combatAchievementVarps: row.varps,
  items: toItems(row),
  quests: questsOf({
    started: row.started ?? [],
    finished: row.finished ?? [],
  }),
  skills: knownSkillsOf(row.xp),
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findProgress = flow(
    SqlSchema.findOne({
      Request: AccountId,
      Result: ProgressRow,
      execute: (id) => sql`
        select
          tiers,
          counts,
          (
            select coalesce(
              json_agg(
                json_build_object('id', id, 'completedCount', completed_count)
                order by id
              ),
              '[]'
            )
            from combat_achievement_tiers where account_id = accounts.id
          ) as combat_tiers,
          varps,
          ids,
          quantities,
          started,
          finished,
          xp
        from accounts
        left join player_diaries on player_diaries.account_id = accounts.id
        left join combat_achievement_varps
          on combat_achievement_varps.account_id = accounts.id
        left join player_items on player_items.account_id = accounts.id
        left join player_quests on player_quests.account_id = accounts.id
        left join player_skills on player_skills.account_id = accounts.id
        where accounts.id = ${id}
      `,
    }),
    Effect.orDie,
    Effect.map(toProgress),
  );

  const findItems = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({ ids: Numbers, quantities: Numbers }),
      execute: (id) =>
        sql`select ids, quantities from player_items where account_id = ${id}`,
    }),
    Effect.orDie,
    Effect.map(Option.match({ onNone: () => [], onSome: toItems })),
  );

  /** Nothing when there is one already. */
  const create = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        id: AccountId,
        username: Schema.String,
        accountType: Schema.Int,
      }),
      Result: Schema.Struct({ id: AccountId }),
      execute: (account) => sql`
        insert into accounts ${sql.insert(account)}
        on conflict (id) do nothing
        returning id
      `,
    }),
    Effect.orDie,
  );

  /**
   * Without a clan or group size, those stay what they are. So does the day the
   * numbers are from, without a day.
   */
  const update = flow(
    SqlSchema.findOne({
      Request: Schema.Struct({
        id: AccountId,
        username: Schema.String,
        pendingUsername: Schema.NullOr(Schema.String),
        reportedName: Schema.String,
        accountType: Schema.Int,
        clan: Schema.UndefinedOr(
          Schema.Struct({
            name: Schema.NullOr(Schema.String),
            rank: Schema.NullOr(Schema.Int),
            icon: Schema.NullOr(Schema.Int),
            title: Schema.NullOr(Schema.String),
          }),
        ),
        groupName: Schema.NullOr(Schema.String),
        gimGroupSize: Schema.UndefinedOr(Schema.NullOr(Schema.Int)),
        isResync: Schema.Boolean,
        areItemsReplaced: Schema.Boolean,
        today: Schema.NullOr(Schema.String),
      }),
      Result: Schema.Struct({ updatedAt: Timestamp.Timestamp }),
      execute: ({ id, clan, ...account }) => sql`
        ${account.today === null ? keepXpKnownAt(sql, sql`id = ${id}`) : sql``}
        update accounts set
          username = ${account.username},
          pending_username = ${account.pendingUsername},
          reported_name = ${account.reportedName},
          account_type = ${account.accountType},
          ${
            clan
              ? sql`
                clan_name = ${clan.name},
                clan_rank = ${clan.rank},
                clan_icon = ${clan.icon},
                clan_title = ${clan.title},
              `
              : sql``
          }
          group_name = ${account.groupName},
          ${
            account.gimGroupSize === undefined
              ? sql``
              : sql`gim_group_size = ${account.gimGroupSize},`
          }
          force_resync = force_resync and not ${account.isResync},
          force_resync_items = force_resync_items and not ${account.areItemsReplaced},
          totals_day = coalesce(${account.today}::date, totals_day, updated_at::date),
          updated_at = now()
        where id = ${id}
        returning updated_at
      `,
    }),
    Effect.orDie,
  );

  const saveNameChange = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        oldName: Schema.String,
        newName: Schema.String,
      }),
      execute: (change) => sql`insert into name_changes ${sql.insert(change)}`,
    }),
    Effect.orDie,
  );

  /**
   * The ones that aren't in here stay. The same goes for everything below. A 0
   * is saved as null for a skill that never had XP.
   */
  const saveSkills = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        skills: Schema.Array(
          Schema.Struct({ id: Schema.String, to: Schema.Int }),
        ),
      }),
      execute: ({ accountId, skills }) => {
        const places = skills.map(({ id }) => SKILL_METRICS[id] ?? 0);
        const changed = sql`
          unnest(${places}::int[], ${skills.map(({ to }) => to)}::int[])
            as changed(place, xp)
        `;
        return sql`
          insert into player_skills (account_id, xp)
          select ${accountId}, array_agg(
            case when changed.place is null then -1 else nullif(xp, 0) end
            order by skill.place
          )
          from generate_series(1, ${Math.max(...places)}) as skill(place)
          left join ${changed} on changed.place = skill.place
          on conflict (account_id) do update set xp = array(
            select case
              when new > 0 then new
              when new is null and place <= cardinality(excluded.xp)
                then case when saved >= 0 then 0 end
              when place <= cardinality(player_skills.xp) then saved
              else -1
            end
            from unnest(excluded.xp, player_skills.xp)
              with ordinality as skill(new, saved, place)
            order by place
          )
        `;
      },
    }),
    Effect.orDie,
  );

  const saveQuests = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        quests: Schema.Array(Schema.Struct({ id: Schema.Int, to: Schema.Int })),
      }),
      execute: ({ accountId, quests }) => {
        const inState = (state: QuestState) =>
          quests.flatMap(({ id, to }) => (to === state ? [id] : []));
        const ids = quests.map(({ id }) => id);
        return sql`
          insert into player_quests (account_id, started, finished)
          values (
            ${accountId},
            ${inState(QuestState.IN_PROGRESS)}::int[],
            ${inState(QuestState.FINISHED)}::int[]
          )
          on conflict (account_id) do update set
            started = array(
              select id from unnest(player_quests.started) as id
              where id <> all(${ids}::int[])
            ) || excluded.started,
            finished = array(
              select id from unnest(player_quests.finished) as id
              where id <> all(${ids}::int[])
            ) || excluded.finished
        `;
      },
    }),
    Effect.orDie,
  );

  const saveDiaries = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        tiers: Schema.Array(Schema.Struct({ id: Schema.Int, to: Schema.Int })),
      }),
      execute: ({ accountId, tiers }) => {
        const ids = tiers.map(({ id }) => id);
        const others = sql`
          unnest(player_diaries.tiers, player_diaries.counts)
            with ordinality as saved(tier, count, i)
          where tier <> all(${ids}::int[])
          order by i
        `;
        return sql`
          insert into player_diaries (account_id, tiers, counts)
          values (${accountId}, ${ids}::int[], ${tiers.map(({ to }) => to)}::int[])
          on conflict (account_id) do update set
            tiers = array(select tier from ${others}) || excluded.tiers,
            counts = array(select count from ${others}) || excluded.counts
        `;
      },
    }),
    Effect.orDie,
  );

  /** One that goes to 0 is taken off. */
  const saveItems = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        items: Schema.Array(Schema.Struct({ id: Schema.Int, to: Schema.Int })),
      }),
      execute: ({ accountId, items }) => {
        const changed = sql`
          unnest(
            ${items.map(({ id }) => id)}::int[],
            ${items.map(({ to }) => to)}::int[]
          ) as changed(id, quantity)
        `;
        const lists = sql`
          coalesce(array_agg(id order by id), '{}'),
          coalesce(array_agg(quantity order by id), '{}'),
          coalesce(array_agg(logged_at order by id), '{}')
        `;
        return sql`
          insert into player_items (account_id, ids, quantities, logged_at)
          select ${accountId}, ${lists}
          from (select *, now()::timestamp as logged_at from ${changed}) as item
          where quantity > 0
          on conflict (account_id) do update
            set (ids, quantities, logged_at) = (
              select ${lists}
              from (
                select
                  id,
                  coalesce(changed.quantity, saved.quantity) as quantity,
                  coalesce(saved.logged_at, now()::timestamp) as logged_at
                from unnest(
                  player_items.ids, player_items.quantities, player_items.logged_at
                ) as saved(id, quantity, logged_at)
                full join ${changed} using (id)
              ) as item
              where quantity > 0
            )
        `;
      },
    }),
    Effect.orDie,
  );

  const saveCombatTiers = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        tiers: Schema.Array(Schema.Struct({ id: Schema.Int, to: Schema.Int })),
      }),
      execute: ({ accountId, tiers }) => sql`
        insert into combat_achievement_tiers (account_id, id, completed_count)
        select ${accountId}, id, completed_count
        from unnest(
          ${tiers.map(({ id }) => id)}::int[],
          ${tiers.map(({ to }) => to)}::int[]
        ) as changed(id, completed_count)
        on conflict (account_id, id) do update set
          completed_count = excluded.completed_count
      `,
    }),
    Effect.orDie,
  );

  const saveCombatVarps = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        varps: Schema.fromJsonString(
          Schema.Record(Schema.String, Schema.Finite),
        ),
      }),
      execute: (row) => sql`
        insert into combat_achievement_varps ${sql.insert(row)}
        on conflict (account_id) do update set varps = excluded.varps
      `,
    }),
    Effect.orDie,
  );

  return {
    findProgress,
    findItems,
    create,
    update,
    saveNameChange,
    saveSkills,
    saveQuests,
    saveDiaries,
    saveItems,
    saveCombatTiers,
    saveCombatVarps,
  };
});
