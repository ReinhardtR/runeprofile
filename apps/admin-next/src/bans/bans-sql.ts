import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

import { Ban, RefusedProfile } from "./bans-api.ts";

const Changed = Schema.Struct({ accountId: AccountId });

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: Ban,
      execute: () => sql`
        select
          account_id, bans.username, reason, note, is_automatic, bans.created_at,
          accounts.id is not null as has_profile
        from bans left join accounts on accounts.id = account_id
        order by bans.created_at desc, bans.username
      `,
    }),
    Effect.orDie,
  );

  /** The ones to decide about first. */
  const listRefused = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: RefusedProfile,
      execute: () => sql`
        select
          account_id, username, sign, is_on_hiscores, days, is_allowed,
          last_refused_at
        from refused_profiles
        order by is_allowed, last_refused_at desc, username
      `,
    }),
    Effect.orDie,
  );

  /** Without a profile, their next sync has to be let in to make one. */
  const unban = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Changed,
      execute: (accountId) => sql`
        with ban as (
          delete from bans where account_id = ${accountId}
          returning account_id, username
        ), allowed as (
          insert into refused_profiles (account_id, username, days, is_allowed)
          select account_id, username, 0, true from ban
          where not exists (select from accounts where id = ban.account_id)
          on conflict (account_id) do update set is_allowed = true
        )
        select account_id from ban
      `,
    }),
    Effect.orDie,
  );

  const setAllowed = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        accountId: AccountId,
        isAllowed: Schema.Boolean,
      }),
      Result: Changed,
      execute: ({ accountId, isAllowed }) => sql`
        update refused_profiles set is_allowed = ${isAllowed}
        where account_id = ${accountId}
        returning account_id
      `,
    }),
    Effect.orDie,
  );

  return { list, listRefused, unban, setAllowed };
});
