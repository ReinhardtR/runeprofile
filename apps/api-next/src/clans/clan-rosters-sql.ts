import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import { AccountId } from "@runeprofile/domain/account";
import { RosterMember, RosterTitles } from "@runeprofile/domain/clan-roster";

import { isCalled } from "./clan-access-sql.ts";

export const Members = Schema.Array(RosterMember);

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const save = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        clanId: Schema.Int,
        members: Schema.fromJsonString(Members),
        titles: Schema.fromJsonString(RosterTitles),
        sentBy: Schema.NullOr(AccountId),
        takenAt: Timestamp.Timestamp,
      }),
      execute: (roster) => sql`
        insert into clan_rosters ${sql.insert(roster)}
        on conflict (clan_id) do update set
          members = excluded.members,
          titles = excluded.titles,
          sent_by = excluded.sent_by,
          taken_at = excluded.taken_at,
          undone_at = null
      `,
    }),
    Effect.orDie,
  );

  /** Of the clan with this name now. None when it was undone. */
  const find = flow(
    SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Schema.Struct({
        members: Members,
        titles: RosterTitles,
        takenAt: Timestamp.Timestamp,
      }),
      execute: (clanName) => sql`
        select members, titles, taken_at
        from clan_rosters join clans on clans.id = clan_id
        where ${isCalled(sql, sql`${clanName}`)}
          and blocked_at is null
          and undone_at is null
      `,
    }),
    Effect.orDie,
  );

  const undo = flow(
    SqlSchema.void({
      Request: Schema.Int,
      execute: (clanId) => sql`
        update clan_rosters set undone_at = now() where clan_id = ${clanId}
      `,
    }),
    Effect.orDie,
  );

  /**
   * The names among these that someone with a profile has or waits for, or had
   * before we banned them.
   */
  const findTakenNames = flow(
    SqlSchema.findAll({
      Request: Schema.Array(Schema.String),
      Result: Schema.Struct({ name: Schema.String }),
      execute: (names) => sql`
        select username as name from accounts
        where lower(username) = any(${names}::text[])
        union all
        select pending_username from accounts
        where lower(pending_username) = any(${names}::text[])
        union all
        select username from bans
        where lower(username) in (select unnest(${names}::text[]))
      `,
    }),
    Effect.orDie,
  );

  return { save, find, undo, findTakenNames };
});
