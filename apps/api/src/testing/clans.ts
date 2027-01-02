import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { accountIdOf, insertMember } from "./rows.ts";

export const MEMBERS = ["Bob", "Cat", "Dan", "Eve", "Fay"] as const;

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000)
    .toISOString()
    .replace("Z", "");

/** One who has been here for a while. */
export const insertKnown = (
  name: string,
  columns: { readonly [column: string]: unknown } = {},
) => insertMember(name, { createdAt: daysAgo(60), ...columns });

/** What their game says about the clan. */
export const says = Effect.fnUntraced(function* (
  name: string,
  ownerName: string,
  {
    daysAgo: days = 0,
    ...columns
  }: {
    readonly daysAgo?: number;
    readonly clanName?: string;
    readonly joinedOn?: string;
  } = {},
) {
  const sql = yield* SqlClient.SqlClient;
  const report = { ownerName, reportedAt: daysAgo(days), ...columns };
  yield* sql`
    insert into clan_reports ${sql.insert({
      accountId: accountIdOf(name),
      clanName: "The Pax",
      ...report,
    })}
    on conflict (account_id, clan_name) do update set ${sql.update(report)}
  `;
});

export const change = Effect.fnUntraced(function* (
  name: string,
  { days, ...columns }: { readonly [column: string]: unknown },
) {
  const sql = yield* SqlClient.SqlClient;
  const times =
    typeof days === "number"
      ? { createdAt: daysAgo(days), updatedAt: daysAgo(days) }
      : {};
  yield* sql`
    update accounts set ${sql.update({ ...times, ...columns })}
    where id = ${accountIdOf(name)}
  `;
});

export const ban = (username: string) =>
  insert("bans", {
    accountId: accountIdOf(username),
    username,
    reason: "Cheating",
  });

/** Alice owns The Pax in the game, and five members say so. */
export const insertPax = Effect.gen(function* () {
  yield* insertKnown("Alice", { clanRank: 126 });
  for (const name of MEMBERS) yield* insertKnown(name);
  for (const name of ["Alice", ...MEMBERS]) yield* says(name, "alice");
});

/** The name of who claimed a clan. Undefined when there is no such clan. */
export const ownerOf = Effect.fnUntraced(function* (clanName = "The Pax") {
  const sql = yield* SqlClient.SqlClient;
  const [clan] = yield* sql<{ readonly owner: string | null }>`
    select username as owner
    from clans left join accounts on accounts.id = owner_id
    where name = ${clanName}
  `;
  return clan?.owner;
});
