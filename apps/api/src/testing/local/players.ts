import { Array, Clock, Effect, Order, Schema } from "effect";
import { SqlClient } from "effect/sql";

import { ClanName } from "@runeprofile/contract/site/clans";
import { Sync } from "@runeprofile/contract/site/plugin";
import { AccountId } from "@runeprofile/domain/account";
import type { HiscoreEntry } from "@runeprofile/domain/hiscores";
import type { Cosmetics } from "@runeprofile/domain/perks";
import { ACHIEVEMENT_DIARIES } from "@runeprofile/runescape/achievement-diaries";
import { COLLECTION_LOG_TABS } from "@runeprofile/runescape/collection-log";
import {
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_VARPS,
} from "@runeprofile/runescape/combat-achievements";
import { FRONTPAGE_EVENT } from "@runeprofile/runescape/frontpage-event";
import { QUESTS } from "@runeprofile/runescape/quests";
import { SKILLS } from "@runeprofile/runescape/skills";
import { getLevelFromXP } from "@runeprofile/runescape/xp";

import { Activities } from "../../activities/activities.ts";
import { ClanSyncs } from "../../clans/clan-syncs.ts";
import { reportOf } from "../../syncs/report.ts";
import { Syncs } from "../../syncs/syncs.ts";
import { asRequest } from "../request.ts";
import { makeUpCompetitions } from "./competitions.ts";

interface Player {
  readonly username: string;
  /** 0 has nothing and 1 nearly everything. */
  readonly progress: number;
  /** How many days ago they came, and how many of every ten they play. */
  readonly since: number;
  readonly daysOfTen: number;
  readonly accountType?: number;
  readonly clan?: { readonly rank: number; readonly title: string };
  readonly group?: { readonly name: string; readonly size: number };
}

const CLAN = "The Pax";
const member = (rank: number, title: string) => ({ clan: { rank, title } });
const inGroup = { accountType: 4, group: { name: "Example Grp", size: 3 } };
const inBigGroup = {
  accountType: 5,
  group: { name: "Example Five", size: 5 },
  progress: 0.2,
  since: 0,
  daysOfTen: 0,
};
/** As wide as a name can be. */
const WIDE_NAME = "WWWWWWWWWWWW";

const PLAYERS: ReadonlyArray<Player> = [
  {
    ...member(126, "Owner"),
    username: "Example",
    progress: 0.75,
    since: 70,
    daysOfTen: 8,
  },
  {
    ...member(125, "Deputy Owner"),
    username: "Ex Iron",
    progress: 0.6,
    since: 40,
    daysOfTen: 6,
    accountType: 1,
  },
  {
    ...member(100, "Captain"),
    username: "Ex Ultimate",
    progress: 0.5,
    since: 35,
    daysOfTen: 5,
    accountType: 2,
  },
  {
    ...member(50, "Sergeant"),
    username: "Ex Maxed",
    progress: 1,
    since: 30,
    daysOfTen: 9,
  },
  {
    ...member(10, "Recruit"),
    username: "Ex Casual",
    progress: 0.3,
    since: 35,
    daysOfTen: 2,
  },
  {
    ...inGroup,
    username: "Ex Group One",
    progress: 0.45,
    since: 30,
    daysOfTen: 7,
  },
  {
    ...inGroup,
    username: "Ex Group Two",
    progress: 0.4,
    since: 30,
    daysOfTen: 5,
  },
  {
    ...inGroup,
    username: "Ex Group Six",
    progress: 0.2,
    since: 30,
    daysOfTen: 5,
  },
  { ...inBigGroup, username: "Ex Five One" },
  { ...inBigGroup, username: "Ex Five Two" },
  { ...inBigGroup, username: "Ex Five Four" },
  { ...inBigGroup, username: "Ex Five Five" },
  {
    ...inBigGroup,
    ...member(50, "Sergeant"),
    username: WIDE_NAME,
  },
  { username: "Ex Old", progress: 0.4, since: 300, daysOfTen: 0 },
  { username: "Ex New", progress: 0, since: 0, daysOfTen: 0 },
];

const BOSSES = [
  "Zulrah",
  "Vorkath",
  "Araxxor",
  "Barrows Chests",
  "General Graardor",
  "Chambers of Xeric",
];

const EVENT_ITEMS = FRONTPAGE_EVENT?.clogItemIds ?? [];
/** The easy ones first. */
const TASKS = Array.sortWith(
  COMBAT_ACHIEVEMENT_TASKS,
  ({ tierId }) => tierId,
  Order.Number,
);
/** Mixed, so everyone has something on every page. */
const ITEMS = Array.sortWith(
  Array.dedupe(
    COLLECTION_LOG_TABS.flatMap(({ pages }) =>
      pages.flatMap(({ items }) => items),
    ),
  ).filter((id) => !EVENT_ITEMS.includes(id)),
  (id) => (id * 7919) % 1009,
  Order.Number,
);

/** Enough of them for a second page, also of those that support us. */
const CLANS = ["Ash", "Ice", "Oak", "Old", "Red", "Sea", "Tin", "Wet"]
  .flatMap((first) =>
    ["Anvil", "Boat", "Crown", "Drum", "Finch", "Lamp", "Mill", "Oxen"].map(
      (second) => `Ex ${first} ${second}`,
    ),
  )
  .map((name) => Schema.decodeSync(ClanName)(name));
const SUPPORTING_CLANS = CLANS.filter((_, index) => index % 7 === 0);

const firstPart = <A>(all: ReadonlyArray<A>, part: number, more = 0) =>
  all.slice(0, Math.floor(all.length * part) + more);

/** Goes up as fast as the days, but more on the one than on the other. */
const uneven = (played: number) => played + 0.7 * Math.sin(played * 1.3);

const skillsOf = ({ progress }: Player, played: number) =>
  Object.fromEntries(
    SKILLS.map((name, i) => {
      const start = progress ** 2 * 1_400_000 * (9.25 + ((i * 7) % 10));
      const gained = uneven(played) * 4000 * (1 + ((i * 5) % 9));
      const minimum = name === "Hitpoints" ? 1154 : 0;
      return [name, Math.floor(minimum + start + gained * (0.2 + progress))];
    }),
  );

const killsOf = ({ progress }: Player, played: number) =>
  Object.fromEntries(
    BOSSES.map((name, i) => [
      name.toLowerCase(),
      Math.floor(progress * 90 * (i + 2) + uneven(played) * (3 + i)),
    ]),
  );

export const idOf = (username: string) =>
  username.toLowerCase().replaceAll(" ", "-").padEnd(28, "0");

/** What their client would send after that many days of playing. */
const syncOf = (player: Player, played: number): typeof Sync.Encoded => {
  const { username, progress, clan } = player;
  const quests = firstPart(QUESTS, progress, Math.floor(played / 5));
  const tasks = firstPart(TASKS, progress ** 2, played);
  const varps = COMBAT_ACHIEVEMENT_VARPS.map((varp, i) => [
    varp,
    tasks
      .filter(({ index }) => Math.floor(index / 32) === i)
      .reduce((bits, { index }) => bits | (1 << (index % 32)), 0),
  ]);
  const varbits = ACHIEVEMENT_DIARIES.flatMap((diary, i) =>
    diary.varbits.map((varbit, tier) => {
      const part = progress * 5 + ((played + i) % 40) / 20 - tier;
      const tasks = diary.tiers[tier] ?? 0;
      return [varbit, Math.floor(tasks * Math.min(1, Math.max(0, part)))];
    }),
  );
  const items = [
    ...firstPart(ITEMS, progress * 0.7, Math.floor(played / 2)),
    ...firstPart(EVENT_ITEMS, progress * 0.9),
  ];
  const kills = killsOf(player, played);
  return {
    id: idOf(username),
    username,
    accountType: player.accountType ?? 0,
    ...(clan && {
      clan: { name: CLAN, icon: clan.rank % 60, owner: "Example", ...clan },
    }),
    ...(player.group && {
      groupName: player.group.name,
      gimGroupSize: player.group.size,
    }),
    varps: Object.fromEntries(varps),
    varbits: Object.fromEntries(varbits),
    items: Object.fromEntries(items.map((id) => [id, 1 + (id % 3)])),
    quests: Object.fromEntries(quests.map(({ id }) => [id, 2])),
    skills: skillsOf(player, played),
    killCounts: kills,
    personalBests: Object.fromEntries(
      Object.keys(kills).map((boss, i) => [boss, 90 + i * 60 - played * 0.6]),
    ),
  };
};

const plays = ({ daysOfTen }: Player, daysAgo: number) =>
  (daysAgo * 7) % 10 < daysOfTen;

const playedBefore = (player: Player, daysAgo: number) =>
  Array.range(daysAgo, player.since).filter((day) => plays(player, day)).length;

/** What the hiscores have for a name, null for one they don't know. */
export const hiscoresOf = (name: string): HiscoreEntry | null => {
  const player = PLAYERS.find(
    ({ username }) => username.toLowerCase() === name.toLowerCase(),
  );
  if (player === undefined || player.progress === 0) return null;
  const played = playedBefore(player, 0);
  const kills = killsOf(player, played);
  return {
    skills: Object.entries(skillsOf(player, played)).map(([name, xp], i) => ({
      id: i + 1,
      name,
      rank: 1000 * (i + 1),
      level: getLevelFromXP(xp),
      xp,
    })),
    activities: BOSSES.map((name, id) => ({
      id,
      name,
      rank: 500 * (id + 1),
      score: kills[name.toLowerCase()] ?? 0,
    })),
  };
};

const standingStill = (at: number, clock: Clock.Clock): Clock.Clock => ({
  currentTimeMillisUnsafe: () => at,
  currentTimeMillis: Effect.succeed(at),
  currentTimeNanosUnsafe: () => BigInt(at) * 1_000_000n,
  currentTimeNanos: Effect.succeed(BigInt(at) * 1_000_000n),
  monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
  monotonicTimeNanos: clock.monotonicTimeNanos,
  sleep: (duration) => clock.sleep(duration),
});

/** Members who never made a profile. */
const NEWCOMERS = CLANS.slice(0, 40).map((name) => name.slice(3));

/** One of staff that changes a little, and one that waits for a yes. */
const sendClanLists = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const clanSyncs = yield* ClanSyncs;
  const owner = AccountId.make(idOf("Example"));
  const members = PLAYERS.flatMap(({ username, clan }) =>
    clan ? [{ name: username, rank: clan.rank, joinedOn: null }] : [],
  );
  const newcomers = NEWCOMERS.map((name, index) => ({
    name,
    rank: index < 6 ? 50 : 10,
    joinedOn: null,
  }));
  const titles = Object.fromEntries(
    PLAYERS.flatMap(({ clan }) =>
      clan ? [[clan.rank, { icon: clan.rank % 60, title: clan.title }]] : [],
    ),
  );
  const send = (changed: { readonly [name: string]: number | null }) =>
    clanSyncs.send(owner, {
      clanName: CLAN,
      members: [...members, ...newcomers].flatMap((member) => {
        const { [member.name]: rank = member.rank } = changed;
        return rank === null ? [] : [{ ...member, rank }];
      }),
      titles,
      isAutomatic: false,
    });

  yield* send({});
  const { waiting } = yield* clanSyncs.overview(owner);
  if (waiting) yield* clanSyncs.confirm(owner, waiting.id);
  yield* send({ "Ex Casual": 50, "Ex Maxed": 100 });
  // As if it would remove too many to do by itself.
  yield* sql`
    insert into clan_syncs
      (clan_id, status, changes, members, titles, started_by, taken_at)
    select clan_id, 'waiting', '[]', (
      select jsonb_agg(
        case when member->>'name' = 'Ex Casual'
          then member || '{"rank": 10}' else member
        end
      )
      from jsonb_array_elements(members) as member
      where member->>'name' not in ('Ex Ultimate', ${WIDE_NAME})
    ), titles, sent_by, now()
    from clan_rosters
  `;
  yield* sql`
    insert into clan_staff (account_id, clan_id)
    select ${idOf("Ex Iron")}, clan_id from clan_rosters
  `;
});

const DAY = 86_400_000;
const DROPS = [20997, 22486, 13576];

/**
 * Has them play for weeks, with a clock that is moved. What a sync does is up to
 * the API itself, so this has nothing to keep up with.
 */
export const makeUpPlayers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const syncs = yield* Syncs;
  const activities = yield* Activities;
  const clock = yield* Clock.Clock;
  const now = yield* Clock.currentTimeMillis;

  const play = Effect.fnUntraced(function* (player: Player, daysAgo: number) {
    const report = yield* Schema.decodeEffect(Sync)(
      syncOf(player, playedBefore(player, daysAgo)),
    );
    yield* asRequest(syncs.sync(reportOf(report)));
    const itemId = DROPS[daysAgo % 11];
    if (itemId !== undefined && daysAgo < player.since) {
      const drop = { itemId, value: 40_000_000 * (1 + (daysAgo % 5)) };
      yield* asRequest(
        activities.add({
          accountId: report.id,
          clanName: report.clan?.name ?? null,
          activities: [{ type: "valuable_drop", data: drop }],
        }),
      );
    }
  });

  for (const daysAgo of Array.range(0, 300).toReversed()) {
    for (const [i, player] of PLAYERS.entries()) {
      const { since } = player;
      if (daysAgo > since || (daysAgo < since && !plays(player, daysAgo))) {
        continue;
      }
      const at = now - daysAgo * DAY - i * 600_000;
      yield* sql`update local_clock set now = to_timestamp(${at / 1000})`;
      yield* play(player, daysAgo).pipe(
        Effect.provideService(Clock.Clock, standingStill(at, clock)),
      );
    }
  }
  yield* sql`update local_clock set now = null`;

  const example = AccountId.make(idOf("Example"));
  const look: Cosmetics = {
    backdrop: "arcane-circle",
    nameEffect: "gold",
    panelTheme: "gilded",
  };
  yield* sql`
    insert into supporters
      (account_id, cosmetics, patreon_tier, has_free_clan_perks)
    values
      (${example}, ${JSON.stringify(look)}, 'clan', true),
      (${idOf("Ex Iron")}, ${JSON.stringify({ nameEffect: "frost" })}, 'supporter', false),
      (${idOf(WIDE_NAME)}, ${JSON.stringify({ nameEffect: "frost" })}, 'supporter', false)
  `;
  const links = { discord: "https://discord.gg/example" };
  yield* sql`
    with clan as (
      insert into clans (name, owner_id, claimed_at)
      values (${CLAN}, ${example}, now())
      returning id
    ), sponsor as (
      insert into clan_sponsors (clan_id, sponsor_id)
      select id, ${example} from clan
    )
    insert into clan_looks (clan_id, status, approved_at, links)
    select id, 'approved', now(), ${JSON.stringify(links)} from clan
  `;
  yield* sendClanLists;
  // Only names, for the list of clans. Nobody looks at these players.
  yield* sql`
    insert into accounts (
      id, username, account_type, clan_name, clan_rank, clan_icon, clan_title,
      updated_at
    )
    select
      lpad(row_number() over ()::text, 28, '0'), 'Ex ' || row_number() over (),
      0, clan.name, case member when 1 then 126 else 10 end, 10, 'Member',
      now() - member % (2 + clan.place % 4) * interval '8 days'
    from unnest(${CLANS}::text[]) with ordinality as clan (name, place),
      generate_series(1, 5 + clan.place * 37 % 50) as member
  `;
  yield* sql`
    with owners as (
      select id, clan_name from accounts
      where clan_name = any (${SUPPORTING_CLANS}::text[]) and clan_rank = 126
    ), supporting as (
      insert into supporters (account_id, patreon_tier, has_free_clan_perks)
      select id, 'clan', true from owners
    ), claimed as (
      insert into clans (name, owner_id, claimed_at)
      select clan_name, id, now() from owners
      returning id, owner_id
    ), paid as (
      insert into clan_sponsors (clan_id, sponsor_id)
      select id, owner_id from claimed
    )
    insert into clan_looks (clan_id, status, approved_at)
    select id, 'approved', now() from claimed
  `;
  yield* makeUpCompetitions({
    name: CLAN,
    members: PLAYERS.flatMap(({ username, clan }) =>
      clan ? [{ id: idOf(username), username }] : [],
    ),
    withoutProfile: NEWCOMERS,
  });
  // The numbers on the front page are estimates of Postgres.
  yield* sql`analyze`;
});
