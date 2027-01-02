import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { BanReason, FakeSign } from "@runeprofile/domain/bans";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

/** For a query on `accounts` that a banned player's data must stay out of. */
export const isNotBanned = (sql: SqlClient.SqlClient) =>
  sql`not exists (select from bans where bans.account_id = accounts.id)`;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const save = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        username: Schema.String,
        reason: BanReason,
        note: Schema.NullOr(Schema.String),
        isAutomatic: Schema.Boolean,
      }),
      execute: (ban) => sql`
        insert into bans ${sql.insert(ban)}
        on conflict (account_id) do update set
          username = case
            -- Banned again while hidden: only the first ban knew the name.
            when ${isPlaceholderUsername(ban.username)} then bans.username
            else excluded.username
          end,
          reason = excluded.reason,
          note = excluded.note,
          is_automatic = excluded.is_automatic
      `,
    }),
    Effect.orDie,
  );

  /** This is no sync, so `updated_at` stays. */
  const hide = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: AccountId, username: Schema.String }),
      execute: ({ id, username }) => sql`
        update accounts set
          username = ${username},
          pending_username = null,
          clan_name = null,
          clan_rank = null,
          clan_icon = null,
          clan_title = null,
          group_name = null
        where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  const removeTokens = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) => sql`delete from profile_tokens where account_id = ${id}`,
    }),
    Effect.orDie,
  );

  const findRefusal = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({ isAllowed: Schema.Boolean }),
      execute: (id) =>
        sql`select is_allowed from refused_profiles where account_id = ${id}`,
    }),
    Effect.orDie,
  );

  const saveRefusal = flow(
    SqlSchema.findOne({
      Request: Schema.Struct({
        accountId: AccountId,
        username: Schema.String,
        sign: FakeSign,
        isOnHiscores: Schema.Boolean,
      }),
      Result: Schema.Struct({
        isAllowed: Schema.Boolean,
        isOnHiscores: Schema.Boolean,
        /** On how many different ones they were refused. */
        days: Schema.Finite,
        daysSinceFirst: Schema.Finite,
      }),
      execute: (refusal) => sql`
        insert into refused_profiles ${sql.insert(refusal)}
        on conflict (account_id) do update set
          username = excluded.username,
          sign = excluded.sign,
          is_on_hiscores = refused_profiles.is_on_hiscores or excluded.is_on_hiscores,
          days = refused_profiles.days
            + (refused_profiles.last_refused_at::date < now()::date)::int,
          last_refused_at = now()
        returning
          is_allowed,
          is_on_hiscores,
          days,
          (extract(epoch from now()::timestamp - first_refused_at) / 86400)::float8
            as days_since_first
      `,
    }),
    Effect.orDie,
  );

  const forgetRefusal = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) =>
        sql`delete from refused_profiles where account_id = ${id}`,
    }),
    Effect.orDie,
  );

  return {
    save,
    hide,
    removeTokens,
    findRefusal,
    saveRefusal,
    forgetRefusal,
  };
});
