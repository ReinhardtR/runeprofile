import { Clock, DateTime, Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { nameKey } from "@runeprofile/domain/clan-roster";
import { metricsNamed } from "@runeprofile/domain/competitions";

import { CompetitionClock } from "../competitions/competition-clock.ts";
import { Competitions } from "../competitions/competitions.ts";
import { runMinute } from "./hiscore-checks.ts";
import { accountIdOf } from "./rows.ts";
import { sync } from "./world.ts";

export const HOUR = 60 * 60_000;
export const DAY = 24 * HOUR;

type Columns = { readonly [column: string]: unknown };

export const columnOf = (millis: number) =>
  DateTime.formatIso(DateTime.makeUnsafe(millis)).slice(0, -1);

/** So many hours from now, for a column. */
export const inHours = (hours: number) =>
  Effect.map(Clock.currentTimeMillis, (now) => columnOf(now + hours * HOUR));

const lastId = Effect.fnUntraced(function* (table: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ readonly id: number }>`
    select max(id) as id from ${sql(table)}
  `;
  return row?.id ?? 0;
});

/** A clan that has an owner here. Gives its id. */
export const claimClan = Effect.fnUntraced(function* (
  ownerName: string | null = null,
  columns: Columns = {},
) {
  yield* insert("clans", {
    name: "The Pax",
    ownerId: ownerName && accountIdOf(ownerName),
    ...columns,
  });
  return yield* lastId("clans");
});

export const makeStaff = (username: string, clanId: number) =>
  insert("clan_staff", { accountId: accountIdOf(username), clanId });

/** The last list of a clan, with these names on it. */
export const applyRoster = Effect.fnUntraced(function* (
  clanId: number,
  names: ReadonlyArray<string>,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`delete from clan_rosters where clan_id = ${clanId}`;
  yield* insert("clan_rosters", {
    clanId,
    members: names.map((name) => ({ name, rank: 1, joinedOn: null })),
    titles: {},
    takenAt: columnOf(yield* Clock.currentTimeMillis),
  });
});

/** One that started yesterday and takes a week, unless it says otherwise. */
export const insertCompetition = Effect.fnUntraced(function* (
  clanId: number,
  {
    metrics = ["Attack"],
    starts = -24,
    ends = 144,
    ...columns
  }: Columns & {
    readonly metrics?: ReadonlyArray<string>;
    /** In hours from now. */
    readonly starts?: number;
    readonly ends?: number;
  } = {},
) {
  yield* insert("competitions", {
    clanId,
    title: "Example",
    metrics: metricsNamed(metrics),
    startsAt: yield* inHours(starts),
    endsAt: yield* inHours(ends),
    stage: starts > 0 ? "planned" : "running",
    ...columns,
  });
  return yield* lastId("competitions");
});

/** Someone who went from the first totals to the second. */
export const insertCompetitor = Effect.fnUntraced(function* (
  competitionId: number,
  username: string,
  [startTotals, totals]: readonly [
    ReadonlyArray<number | null>,
    ReadonlyArray<number | null>,
  ],
  { hasProfile = true, ...columns }: Columns = {},
) {
  const startAt = yield* inHours(-24);
  yield* insert("competition_players", {
    competitionId,
    nameKey: nameKey(username),
    username,
    accountId: hasProfile ? accountIdOf(username) : null,
    isExcluded: false,
    countsFrom: startAt,
    startTotals,
    startAt,
    startSource: "plugin",
    totals,
    misses: 0,
    ...columns,
  });
});

export const readRanking = Effect.fnUntraced(function* (id: number) {
  const competitions = yield* Competitions;
  return yield* competitions.get(id, { direction: "next", limit: 100 });
});

/** `["1 Alice 500", "- Bob 0"]`, with a question mark for no numbers. */
export const rankingOf = Effect.fnUntraced(function* (id: number) {
  const { players } = yield* readRanking(id);
  return players.map(
    ({ rank, username, gained }) =>
      `${rank ?? "-"} ${username} ${gained ?? "?"}`,
  );
});

export const advance = CompetitionClock.use((clock) => clock.advance);

/** Both jobs of a minute. Gives how the checks went. */
export const runJobs = Effect.gen(function* () {
  yield* advance;
  return (yield* runMinute).counts;
});

const PAX = { name: "The Pax", rank: 1, icon: 1, title: "Member" };

/** Of someone in the clan. Also when the clock of the test isn't the real one. */
export const syncAs = Effect.fnUntraced(function* (
  name: string,
  xp: number,
  more: object = {},
) {
  const sql = yield* SqlClient.SqlClient;
  const at = yield* inHours(0);
  const answer = yield* sync({
    id: accountIdOf(name),
    username: name,
    skills: { Attack: xp, Mining: 50 },
    clan: PAX,
    ...more,
  });
  yield* sql`
    update accounts set updated_at = ${at}::timestamp
    where id = ${accountIdOf(name)}
  `;
  return answer;
});
