import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { insertKnown } from "./clans.ts";
import {
  applyRoster,
  insertCompetition,
  insertCompetitor,
} from "./competitions.ts";
import {
  accountIdOf,
  insertClan,
  insertLook,
  insertMember,
  insertStaff,
} from "./rows.ts";

/** A clan with something in every table that is about one. */
export const fillClan = Effect.fnUntraced(function* (
  clanName: string,
  { owner, staff }: { readonly owner: string; readonly staff: string },
) {
  const clanId = yield* insertClan(owner, clanName);
  yield* insertStaff(staff, clanId);
  yield* insert("supporters", {
    accountId: accountIdOf(staff),
    hasFreeClanPerks: true,
  });
  yield* insertLook(staff, {
    clanName,
    links: { website: `https://${staff.toLowerCase()}.com/` },
  });
  yield* applyRoster(clanId, [owner, staff, `Friend ${clanId}`]);
  yield* insert("clan_syncs", {
    clanId,
    status: "applied",
    changes: "[]",
    startedBy: accountIdOf(staff),
    takenAt: "now",
  });
  yield* insert("clan_name_changes", {
    clanId,
    oldName: `Before ${clanId}`,
    newName: clanName,
  });
  yield* insertMember(`Denied ${clanId}`, { clanName: null });
  yield* insert("clan_claims", {
    accountId: accountIdOf(`Denied ${clanId}`),
    clanId,
    status: "denied",
  });
  const competitionId = yield* insertCompetition(clanId);
  yield* insertCompetitor(competitionId, staff, [[1], [5]]);
  return { clanId, competitionId };
});

const PARTS = [
  "clan_staff",
  "clan_looks",
  "clan_sponsors",
  "clan_rosters",
  "clan_syncs",
  "competitions",
] as const;

/** All that a clan has, except for its name and what it was called. */
export const contentOf = Effect.fnUntraced(function* (clanId: number) {
  const sql = yield* SqlClient.SqlClient;
  const parts = yield* Effect.forEach(PARTS, (table) =>
    Effect.map(
      sql`select * from ${sql(table)} where clan_id = ${clanId}
        order by ${sql(table)}::text`,
      (rows) => [table, rows] as const,
    ),
  );
  return {
    clan: yield* sql`
      select owner_id, claimed_at, blocked_at, created_at from clans
      where id = ${clanId}
    `,
    parts,
    claims: yield* sql`
      select * from clan_claims where clan_id = ${clanId} order by account_id
    `,
    players: yield* sql`
      select players.* from competition_players as players
      join competitions on competitions.id = competition_id
      where clan_id = ${clanId}
      order by name_key
    `,
  };
});

/** `["The Pax", "The Pox (lost)"]`, in the order that they came. */
export const clanNames = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const clans = yield* sql<{ readonly clan: string }>`
    select concat(
      name, case when name_lost_at is not null then ' (lost)' end
    ) as clan
    from clans order by id
  `;
  return clans.map(({ clan }) => clan);
});

export const insertOthers = (names: ReadonlyArray<string>, clanName: string) =>
  Effect.forEach(names, (name) => insertKnown(name, { clanName }), {
    discard: true,
  });
