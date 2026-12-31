import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import { StoredAccountType } from "@runeprofile/domain/account";
import { PerksOfSupport } from "@runeprofile/domain/perks";

import {
  SavedClan,
  SavedItems,
  savedClan,
  savedItems,
} from "../profiles/player-sql.ts";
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

  return { findMembers };
});
