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

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** Planned or running. */
  const countOpen = flow(
    SqlSchema.findOne({
      Request: Schema.Struct({ clanId: Id, now: Millis }),
      Result: Schema.Struct({ total: Schema.Finite }),
      execute: ({ clanId, now }) => sql`
        select count(*)::int as total from competitions
        where clan_id = ${clanId} and cancelled_at is null and ends_at > ${now}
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
        where id = ${id} and clan_id = ${clanId} and cancelled_at is null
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

  const cancel = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: Id, now: Millis }),
      execute: ({ id, now }) => sql`
        with forgotten as (
          update competition_players set next_check_at = null
          where competition_id = ${id} and next_check_at is not null
        )
        update competitions set cancelled_at = ${now} where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  const setExcluded = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        id: Id,
        nameKey: Schema.String,
        isExcluded: Schema.Boolean,
      }),
      execute: ({ id, nameKey, isExcluded }) => sql`
        update competition_players set is_excluded = ${isExcluded}
        where competition_id = ${id} and name_key = ${nameKey}
      `,
    }),
    Effect.orDie,
  );

  return { countOpen, create, lock, change, cancel, setExcluded };
});
