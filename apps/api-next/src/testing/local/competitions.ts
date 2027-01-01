import { Array, Clock, DateTime, Effect } from "effect";
import { SqlClient } from "effect/sql";

import { nameKey } from "@runeprofile/domain/clan-roster";
import { ALL_SKILLS, metricsNamed } from "@runeprofile/domain/competitions";

/** Some of the clan play without RuneProfile. */
const WITHOUT_PROFILE = [
  "Pax Angler",
  "Pax Baker",
  "Pax Climber",
  ...Array.makeBy(48, (i) => `Pax Nr ${i + 1}`),
];

const COMPETITIONS = [
  {
    title: "Fishing and cooking",
    metrics: ["Fishing", "Cooking"],
    hours: [-480, -312],
    stage: "ended",
    isSettled: true,
    most: 400_000,
    others: 2,
  },
  {
    title: "Boss night",
    metrics: ["Zulrah", "Vorkath", "Araxxor", "Barrows Chests"],
    hours: [-27, -3],
    stage: "ended",
    isSettled: false,
    most: 40,
    others: 3,
  },
  {
    title: "First week of the year",
    metrics: ALL_SKILLS,
    hours: [-120, 52],
    stage: "running",
    isSettled: false,
    most: 600_000,
    others: WITHOUT_PROFILE.length,
  },
  {
    title: "Slayer weekend",
    metrics: ["Slayer"],
    hours: [26, 74],
    stage: "planned",
    isSettled: false,
    most: 0,
    others: 0,
  },
] as const;

/** One of each kind for a clan, with these of its members in them. */
export const makeUpCompetitions = Effect.fnUntraced(function* (clan: {
  readonly name: string;
  readonly ownerId: string;
  readonly members: ReadonlyArray<{
    readonly id: string;
    readonly username: string;
  }>;
}) {
  const sql = yield* SqlClient.SqlClient;
  const now = yield* Clock.currentTimeMillis;
  const at = (hours: number) =>
    DateTime.formatIso(DateTime.makeUnsafe(now + hours * 3_600_000)).slice(
      0,
      -1,
    );

  const [row] = yield* sql<{ readonly id: number }>`
    insert into clans (name, owner_id, claimed_at)
    values (${clan.name}, ${clan.ownerId}, now())
    on conflict (lower(name)) do update set owner_id = excluded.owner_id
    returning id
  `;
  const clanId = row?.id ?? 0;
  const people = [
    ...clan.members,
    ...WITHOUT_PROFILE.map((username) => ({ id: null, username })),
  ];
  const members = people.map(({ username }) => ({
    name: username,
    rank: 1,
    joinedOn: null,
  }));
  yield* sql`
    insert into clan_rosters (clan_id, members, titles, taken_at)
    values (${clanId}, ${JSON.stringify(members)}, '{}', now())
  `;

  for (const competition of COMPETITIONS) {
    const { title, stage, isSettled, most, others } = competition;
    const [starts, ends] = competition.hours;
    const metrics = metricsNamed(competition.metrics);
    const [created] = yield* sql<{ readonly id: number }>`
      insert into competitions ${sql.insert({
        clanId,
        title,
        metrics,
        startsAt: at(starts),
        endsAt: at(ends),
        stage,
        settledAt: isSettled ? at(ends + 5) : null,
      })}
      returning id
    `;
    const competitionId = created?.id ?? 0;
    const players =
      stage === "planned" ? [] : people.slice(0, clan.members.length + others);
    for (const [i, { id, username }] of players.entries()) {
      // The last has no numbers, and the third came halfway.
      const isUnknown = i > 0 && i === players.length - 1;
      const startAt = at(i === 2 ? starts + 30 : starts);
      const start = metrics.map((_, m) =>
        isUnknown ? null : 1_000_000 + i * 1000 + m,
      );
      const totals = start.map(
        (total, m) =>
          total &&
          total +
            Math.floor((most * ((i * 5 + m * 7) % 11)) / (11 * (1 + i / 2))),
      );
      const isConfirmed = isSettled || i % 2 === 0;
      yield* sql`
        insert into competition_players ${sql.insert({
          competitionId,
          nameKey: nameKey(username),
          username,
          accountId: id,
          countsFrom: startAt,
          startTotals: start,
          startAt: isUnknown ? null : startAt,
          startSource: isUnknown ? null : "hiscores",
          totals,
          totalsAt: isUnknown ? null : at(Math.min(ends, 0)),
          totalsSource: isUnknown ? null : "hiscores",
          confirmedAt: ends < 0 && isConfirmed ? at(ends + 1) : null,
        })}
      `;
    }
  }
});
