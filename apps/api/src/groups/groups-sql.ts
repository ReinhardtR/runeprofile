import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { FoundGroup } from "@runeprofile/contract/site/search";
import { Timestamp } from "@runeprofile/database";
import { StoredAccountType } from "@runeprofile/domain/account";
import { PerksOfSupport } from "@runeprofile/domain/perks";

import { isNotBanned } from "../bans/bans-sql.ts";
import {
  SavedClan,
  SavedItems,
  savedClan,
  savedItems,
} from "../profiles/player-sql.ts";
import { startsWith } from "../search/starts-with.ts";
import { support } from "../supporters/supporters-sql.ts";

const MemberRow = Schema.Struct({
  groupName: Schema.String,
  username: Schema.String,
  accountType: StoredAccountType,
  perks: PerksOfSupport,
  clan: SavedClan,
  defaultClogPage: Schema.NullOr(Schema.String),
  createdAt: Timestamp.Timestamp,
  updatedAt: Timestamp.Timestamp,
  items: SavedItems,
});
export interface MemberRow extends Schema.Schema.Type<typeof MemberRow> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findMembers = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: MemberRow,
      execute: (group) => sql`
        select
          group_name,
          username,
          account_type,
          ${support(sql)} as perks,
          ${savedClan(sql)} as clan,
          default_clog_page,
          created_at,
          updated_at,
          ${savedItems(sql)} as items
        from accounts
        where lower(group_name) = ${group.toLowerCase()}
        order by lower(username)
      `,
    }),
    Effect.orDie,
  );

  const search = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ start: Schema.String, limit: Schema.Int }),
      Result: FoundGroup,
      execute: ({ start, limit }) => sql`
        select min(group_name) as name, count(*)::int as members
        from accounts
        where ${startsWith(sql, sql`group_name`, start)} and ${isNotBanned(sql)}
        group by lower(group_name)
        order by lower(group_name) using ~<~
        limit ${limit}
      `,
    }),
    Effect.orDie,
  );

  return { findMembers, search };
});
