import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

import { Millis } from "./millis.ts";

const Id = Schema.Int;

const plan = {
  title: Schema.String,
  metrics: Schema.Array(Schema.Int),
  startsAt: Millis,
  endsAt: Millis,
};

const Editable = Schema.Struct({
  ...plan,
  id: Id,
  clanId: Id,
  settledAt: Schema.NullOr(Millis),
});

const FormerName = Schema.Struct({
  username: Schema.String,
  formerName: Schema.String,
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** Planned or running. */
  const countOpen = flow(
    SqlSchema.findOne({
      Request: Schema.Struct({ clanId: Id, now: Millis }),
      Result: Schema.Struct({ total: Schema.Finite }),
      execute: ({ clanId, now }) => sql`
        select count(*)::int as total from competitions
        where clan_id = ${clanId} and ends_at > ${now}
      `,
    }),
    Effect.orDie,
  );

  const create = flow(
    SqlSchema.findOne({
      Request: Schema.Struct({ ...plan, clanId: Id, createdBy: AccountId }),
      Result: Schema.Struct({ id: Id }),
      execute: ({ clanId, title, metrics, startsAt, endsAt, createdBy }) => sql`
        insert into competitions
          (clan_id, title, metrics, starts_at, ends_at, created_by)
        values (
          ${clanId}, ${title}, ${metrics}::smallint[], ${startsAt}, ${endsAt},
          ${createdBy}
        )
        returning id
      `,
    }),
    Effect.orDie,
  );

  /** For a transaction: until it's over, this one doesn't start or settle. */
  const lock = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ id: Id, clanId: Id }),
      Result: Editable,
      execute: ({ id, clanId }) => sql`
        select id, clan_id, title, metrics, starts_at, ends_at, settled_at
        from competitions
        where id = ${id} and clan_id = ${clanId}
        for update
      `,
    }),
    Effect.orDie,
  );

  /** With another end, what was asked before the old one is asked again. */
  const change = flow(
    SqlSchema.void({
      Request: Schema.Struct({ ...plan, id: Id }),
      execute: ({ id, title, metrics, startsAt, endsAt }) => sql`
        update competitions set
          title = ${title},
          metrics = ${metrics}::smallint[],
          starts_at = ${startsAt},
          ends_at = ${endsAt},
          stage = case
            when stage <> 'planned' and ends_at <> ${endsAt} then 'running'
            else stage
          end
        where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  const remove = flow(
    SqlSchema.void({
      Request: Id,
      execute: (id) => sql`delete from competitions where id = ${id}`,
    }),
    Effect.orDie,
  );

  const setExcluded = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        id: Id,
        nameKeys: Schema.Array(Schema.String),
        isExcluded: Schema.Boolean,
      }),
      execute: ({ id, nameKeys, isExcluded }) => sql`
        update competition_players set is_excluded = ${isExcluded}
        where competition_id = ${id} and name_key = any(${nameKeys}::text[])
      `,
    }),
    Effect.orDie,
  );

  /** What players were called when they came in, when it's not their name now. */
  const findFormerNames = flow(
    SqlSchema.findAll({
      Request: Id,
      Result: FormerName,
      execute: (id) => sql`
        select accounts.username, old_name as former_name
        from competition_players as players
        join accounts on accounts.id = players.account_id
        cross join lateral (
          select old_name from name_changes
          where name_changes.account_id = accounts.id
            and changed_at > counts_from
          order by changed_at
          limit 1
        ) as first_change
        where competition_id = ${id}
          and lower(old_name) <> lower(accounts.username)
      `,
    }),
    Effect.orDie,
  );

  return {
    countOpen,
    create,
    lock,
    change,
    remove,
    setExcluded,
    findFormerNames,
  };
});
