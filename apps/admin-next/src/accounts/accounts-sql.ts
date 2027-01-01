import { Effect, Schema, Struct, flow } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { STALE_HOLDER_DAYS } from "@runeprofile/runescape/usernames";

import { SearchFor } from "../api/search-for.ts";
import { Timestamp } from "../api/timestamp.ts";
import { Account, Holder, Perk, isPartOfId } from "./account.ts";

const PERK_COLUMNS = {
  isEarlySupporter: "is_early_supporter",
  hasFreeClanPerks: "has_free_clan_perks",
  isClanEditor: "is_clan_editor",
} satisfies Record<Perk, string>;

const Row = Schema.Struct({
  ...Struct.omit(Account.fields, ["perks", "wantedName"]),
  isEarlySupporter: Schema.Boolean,
  hasFreeClanPerks: Schema.Boolean,
  isClanEditor: Schema.Boolean,
  pendingUsername: Schema.NullOr(Schema.String),
  holder: Schema.NullOr(Holder),
});
export interface Row extends Schema.Schema.Type<typeof Row> {}

/** Two of its characters mean something in a pattern. */
export const literally = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** As in apps/api-next. */
export const support = (sql: SqlClient.SqlClient) => sql`(
  select json_build_object(
    'cosmetics', cosmetics,
    'isEarlySupporter', is_early_supporter,
    'patreonTier', patreon_tier
  )
  from supporters where account_id = accounts.id
)`;

const isStale = (sql: SqlClient.SqlClient, table: string) =>
  sql`${sql(table)}.updated_at < now() - make_interval(days => ${STALE_HOLDER_DAYS})`;

/** Who has the name that `accounts` waits for. */
export const holder = (sql: SqlClient.SqlClient) => sql`(
  select json_build_object(
    'username', holder.username,
    'updatedAt', holder.updated_at::text,
    'idleDays', extract(day from now() - holder.updated_at),
    'isStale', ${isStale(sql, "holder")}
  )
  from accounts as holder
  where lower(holder.username) = lower(accounts.pending_username)
    and holder.id <> accounts.id
)`;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const select = (
    where: Statement.Fragment,
    order: Statement.Fragment,
    limit: number,
  ) => sql`
    select
      accounts.id, accounts.username, accounts.updated_at, accounts.created_at,
      account_type,
      clan_name, clan_rank, clan_icon, clan_title, group_name,
      bans.username as banned_name,
      force_resync as is_resync_queued,
      force_resync_items as is_log_quiet,
      is_early_supporter is true as is_early_supporter,
      has_free_clan_perks is true as has_free_clan_perks,
      is_clan_editor is true as is_clan_editor,
      ${support(sql)} as support,
      pending_username,
      ${holder(sql)} as holder
    from accounts
    left join bans on bans.account_id = accounts.id
    left join supporters on supporters.account_id = accounts.id
    where ${where}
    order by ${order}
    limit ${limit}
  `;

  const search = flow(
    SqlSchema.findAll({
      Request: SearchFor,
      Result: Row,
      execute: ({ limit, term }) => {
        if (isPartOfId(term)) {
          const start = `${literally(term)}%`;
          return select(
            sql`accounts.id like ${start}`,
            sql`accounts.id`,
            limit,
          );
        }
        const name = sql`lower(coalesce(bans.username, accounts.username))`;
        const lower = term.toLowerCase();
        const start = `${literally(lower)}%`;
        return select(
          sql`lower(accounts.username) like ${`%${start}`}
            or lower(bans.username) like ${`%${start}`}`,
          sql`${name} <> ${lower}, ${name} not like ${start}, ${name}`,
          limit,
        );
      },
    }),
    Effect.orDie,
  );

  /** Someone who is banned keeps the name they had, but only for the admin. */
  const find = flow(
    SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Row,
      execute: (username) => {
        const hasName = sql`lower(username) = ${username.toLowerCase()}`;
        return select(
          sql`accounts.id in (
            select id from accounts where ${hasName}
            union all
            select account_id from bans where ${hasName}
          )`,
          sql`lower(accounts.username) = ${username.toLowerCase()} desc, accounts.id`,
          1,
        );
      },
    }),
    Effect.orDie,
  );

  const findHolder = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        username: Schema.String,
        updatedAt: Timestamp,
      }),
      Result: Schema.Struct({
        id: AccountId,
        username: Schema.String,
        updatedAt: Schema.String,
        isStale: Schema.Boolean,
      }),
      execute: ({ username, updatedAt }) => sql`
        select id, username, updated_at, ${isStale(sql, "accounts")} as is_stale
        from accounts
        where username = ${username} and updated_at = ${updatedAt}
      `,
    }),
    Effect.orDie,
  );

  const clearName = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ accountId: AccountId, name: Schema.String }),
      Result: Schema.Struct({ id: AccountId }),
      execute: ({ accountId, name }) => sql`
        update accounts set pending_username = null
        where id = ${accountId} and pending_username = ${name}
        returning id
      `,
    }),
    Effect.orDie,
  );

  /** The one of the items stays: it can be for items that were deleted. */
  const setResync = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        accountId: AccountId,
        isQueued: Schema.Boolean,
      }),
      Result: Schema.Struct({ id: AccountId }),
      execute: ({ accountId, isQueued }) => sql`
        update accounts
        set
          force_resync = ${isQueued},
          force_resync_items = force_resync_items or ${isQueued}
        where id = ${accountId}
        returning id
      `,
    }),
    Effect.orDie,
  );

  const setPerk = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        accountId: AccountId,
        perk: Perk,
        isGranted: Schema.Boolean,
      }),
      Result: Schema.Struct({ accountId: AccountId }),
      execute: ({ accountId, perk, isGranted }) => {
        const column = sql(PERK_COLUMNS[perk]);
        return sql`
          insert into supporters (account_id, ${column})
          select id, ${isGranted} from accounts where id = ${accountId}
          on conflict (account_id) do update set
            ${column} = excluded.${column},
            updated_at = now()
          returning account_id
        `;
      },
    }),
    Effect.orDie,
  );

  return { search, find, findHolder, clearName, setResync, setPerk };
});
