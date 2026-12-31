import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { SqlClient } from "effect/sql";

import { Postgres, insert } from "@runeprofile/database/testing";
import type { AccountId } from "@runeprofile/domain/account";
import { NO_PROGRESS } from "@runeprofile/domain/progress";
import { QuestState } from "@runeprofile/runescape/quests";
import { SKILLS } from "@runeprofile/runescape/skills";

import { accountIdOf } from "../testing/rows.ts";
import * as SyncsSql from "./syncs-sql.ts";

const ME = accountIdOf("me");
const OTHER = accountIdOf("other");

const TestLayer = Layer.effectDiscard(
  insert("accounts", [
    { id: ME, username: "Me", accountType: 0 },
    { id: OTHER, username: "Other", accountType: 0 },
  ]),
).pipe(Layer.provideMerge(Postgres.layer));
const onOwnDatabase = Effect.provide(TestLayer);

const { NOT_STARTED, IN_PROGRESS: STARTED, FINISHED } = QuestState;

type Changed = ReadonlyArray<readonly [id: number, to: number]>;
const toChanges = (changed: Changed) => changed.map(([id, to]) => ({ id, to }));

const setUp = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const queries = yield* SyncsSql.make;
  const row = Effect.fnUntraced(function* (table: string, id = ME) {
    const [row] =
      yield* sql`select * from ${sql(table)} where account_id = ${id}`;
    if (!row) return undefined;
    const { accountId: _, ...columns } = row;
    return columns;
  });
  return {
    sql,
    findProgress: queries.findProgress(ME),
    skills: (xp: { readonly [skill: string]: number }, accountId = ME) =>
      queries.saveSkills({
        accountId,
        skills: Object.entries(xp).map(([id, to]) => ({ id, to })),
      }),
    quests: (changed: Changed, accountId = ME) =>
      queries.saveQuests({ accountId, quests: toChanges(changed) }),
    diaries: (changed: Changed, accountId = ME) =>
      queries.saveDiaries({ accountId, tiers: toChanges(changed) }),
    items: (changed: Changed, accountId = ME) =>
      queries.saveItems({ accountId, items: toChanges(changed) }),
    combat: (changed: Changed, accountId: AccountId = ME) =>
      Effect.forEach(changed, ([id, completedCount]) =>
        queries.saveCombatTiers({
          accountId,
          tiers: [{ id, to: completedCount }],
        }),
      ),
    row,
  };
});

describe("skills", () => {
  it.effect("have a place each, up to the last one we know", () =>
    Effect.gen(function* () {
      const { skills, row } = yield* setUp;
      yield* skills({ Mining: 300, Attack: 100 });
      assert.deepStrictEqual(yield* row("player_skills"), {
        xp: [100, -1, 300],
      });
      // Whichever list is longer.
      yield* skills({ Strength: 400, Mining: 301 });
      yield* skills({ Hitpoints: 200 });
      assert.deepStrictEqual(yield* row("player_skills"), {
        xp: [100, 200, 301, 400],
      });
      yield* skills({ Attack: 0, Hitpoints: 150 }, OTHER);
      yield* skills({ Attack: 0, Hitpoints: 150 });
      assert.deepStrictEqual(yield* row("player_skills"), {
        xp: [0, 150, 301, 400],
      });
    }).pipe(onOwnDatabase),
  );

  it.effect("tell which ones never had XP from what we never heard of", () =>
    Effect.gen(function* () {
      const { skills, row, findProgress } = yield* setUp;
      yield* skills({ Attack: 0, Strength: 5 });
      assert.deepStrictEqual(yield* row("player_skills"), {
        xp: [null, -1, -1, 5],
      });
      yield* skills({ Hitpoints: 0, Smithing: 0 });
      yield* skills({ Attack: 0 });
      assert.deepStrictEqual(yield* row("player_skills"), {
        xp: [null, null, -1, 5, -1, null],
      });
      assert.deepStrictEqual((yield* findProgress).skills, [
        { name: "Attack", xp: 0 },
        { name: "Hitpoints", xp: 0 },
        { name: "Strength", xp: 5 },
        { name: "Smithing", xp: 0 },
      ]);

      yield* skills({ Attack: 7 });
      yield* skills({ Hitpoints: 0 });
      assert.deepStrictEqual((yield* findProgress).skills.slice(0, 2), [
        { name: "Attack", xp: 7 },
        { name: "Hitpoints", xp: 0 },
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("can all have the most XP there is", () =>
    Effect.gen(function* () {
      const { skills, row } = yield* setUp;
      yield* skills(
        Object.fromEntries(SKILLS.map((name) => [name, 200_000_000])),
      );
      assert.deepStrictEqual(yield* row("player_skills"), {
        xp: SKILLS.map(() => 200_000_000),
      });
    }).pipe(onOwnDatabase),
  );

  it.effect("are only the ones that we know", () =>
    Effect.gen(function* () {
      const { skills, row } = yield* setUp;
      yield* skills({ Attack: 5, Nonsense: 6 });
      assert.deepStrictEqual(yield* row("player_skills"), { xp: [5] });
    }).pipe(onOwnDatabase),
  );
});

describe("quests", () => {
  it.effect("are listed by state, without the ones that aren't started", () =>
    Effect.gen(function* () {
      const { quests, row } = yield* setUp;
      yield* quests([
        [6, FINISHED],
        [10, STARTED],
        [11, STARTED],
        [17, NOT_STARTED],
      ]);
      assert.deepStrictEqual(yield* row("player_quests"), {
        started: [10, 11],
        finished: [6],
      });
      yield* quests([
        [10, FINISHED],
        [6, FINISHED],
        [12, STARTED],
      ]);
      assert.deepStrictEqual(yield* row("player_quests"), {
        started: [11, 12],
        finished: [10, 6],
      });
      yield* quests([
        [6, NOT_STARTED],
        [11, NOT_STARTED],
      ]);
      assert.deepStrictEqual(yield* row("player_quests"), {
        started: [12],
        finished: [10],
      });
      assert.isUndefined(yield* row("player_quests", OTHER));
    }).pipe(onOwnDatabase),
  );
});

describe("diaries", () => {
  it.effect("keep the tiers that didn't change", () =>
    Effect.gen(function* () {
      const { diaries, row } = yield* setUp;
      yield* diaries([
        [10, 10],
        [11, 4],
        [20, 7],
      ]);
      yield* diaries([
        [11, 12],
        [52, 1],
      ]);
      assert.deepStrictEqual(yield* row("player_diaries"), {
        tiers: [10, 20, 11, 52],
        counts: [10, 7, 12, 1],
      });
      yield* diaries([[10, 0]]);
      yield* diaries([[10, 0]]);
      assert.deepStrictEqual(yield* row("player_diaries"), {
        tiers: [20, 11, 52, 10],
        counts: [7, 12, 1, 0],
      });
      assert.isUndefined(yield* row("player_diaries", OTHER));
    }).pipe(onOwnDatabase),
  );
});

describe("items", () => {
  it.effect("keep the time they were logged", () =>
    Effect.gen(function* () {
      const { items, row, sql } = yield* setUp;
      yield* items([
        [9, 1],
        [5, 3],
      ]);
      yield* sql`
        update player_items set
          logged_at = '{2025-01-02 03:04:05.678,2025-01-03 00:00:00}'
      `;
      yield* items([
        [7, 1],
        [5, 2],
        [9, 0],
        [8, 0],
      ]);
      assert.deepInclude(yield* row("player_items"), {
        ids: [5, 7],
        quantities: [2, 1],
      });
      const [first] =
        yield* sql`select logged_at[1]::text as at from player_items`;
      assert.strictEqual(first?.["at"], "2025-01-02 03:04:05.678");
    }).pipe(onOwnDatabase),
  );

  it.effect("can all go away, or never have been there", () =>
    Effect.gen(function* () {
      const { items, row } = yield* setUp;
      const nothing = { ids: [], quantities: [], loggedAt: [] };
      yield* items([[9, 0]]);
      assert.deepStrictEqual(yield* row("player_items"), nothing);
      yield* items([[9, 1]]);
      yield* items([[9, 0]]);
      assert.deepStrictEqual(yield* row("player_items"), nothing);
    }).pipe(onOwnDatabase),
  );
});

it.effect("someone new has no progress", () =>
  Effect.gen(function* () {
    const { findProgress } = yield* setUp;
    assert.deepStrictEqual(yield* findProgress, NO_PROGRESS);
  }).pipe(onOwnDatabase),
);

it.effect("everything goes away with the account", () =>
  Effect.gen(function* () {
    const { skills, quests, diaries, items, row, sql } = yield* setUp;
    yield* skills({ Attack: 1 });
    yield* quests([[6, FINISHED]]);
    yield* diaries([[10, 1]]);
    yield* items([[9, 1]]);
    yield* sql`delete from accounts where id = ${ME}`;
    const left = yield* Effect.forEach(
      ["player_skills", "player_quests", "player_diaries", "player_items"],
      (table) => row(table),
    );
    assert.deepStrictEqual(
      left.filter((row) => row !== undefined),
      [],
    );
  }).pipe(onOwnDatabase),
);

const Changes = (ids: ReadonlyArray<number>, values: ReadonlyArray<number>) =>
  Schema.Array(Schema.Tuple([Schema.Literals(ids), Schema.Literals(values)]));

const Step = Schema.Struct({
  skills: Schema.Array(
    Schema.Tuple([
      Schema.Literals(["Attack", "Mining", "Sailing"]),
      Schema.Literals([0, 100, 200_000_000]),
    ]),
  ),
  quests: Changes([6, 10, 17], [NOT_STARTED, STARTED, FINISHED]),
  diaries: Changes([0, 13, 112], [0, 5, 10]),
  items: Changes([5, 9, 7], [0, 1, 65_535]),
  combat: Changes([1, 2], [0, 40]),
});

/** The last one of each. */
const lastOf = <K, V>(changes: ReadonlyArray<readonly [K, V]>) => [
  ...new Map(changes),
];

it.effect.prop(
  "what is saved step by step is read back",
  { steps: Schema.Array(Step).check(Schema.isMaxLength(6)) },
  ({ steps }) =>
    Effect.gen(function* () {
      const save = yield* setUp;
      const all = {
        skills: new Map<string, number>(),
        quests: new Map<number, number>(),
        diaries: new Map<number, number>(),
        items: new Map<number, number>(),
        combat: new Map<number, number>(),
      };
      for (const step of steps) {
        const changes = {
          skills: lastOf(step.skills),
          quests: lastOf(step.quests),
          diaries: lastOf(step.diaries),
          items: lastOf(step.items),
          combat: lastOf(step.combat),
        };
        for (const [id, to] of changes.skills) all.skills.set(id, to);
        for (const kind of ["quests", "diaries", "items", "combat"] as const) {
          for (const [id, to] of changes[kind]) all[kind].set(id, to);
          if (changes[kind].length > 0) yield* save[kind](changes[kind]);
        }
        if (changes.skills.length > 0) {
          yield* save.skills(Object.fromEntries(changes.skills));
        }
      }

      const found = yield* save.findProgress;
      const byId = (map: Map<number, number>, without?: number) =>
        [...map]
          .filter(([, value]) => value !== without)
          .toSorted(([a], [b]) => a - b);
      assert.deepStrictEqual(
        new Map(found.skills.map(({ name, xp }) => [name as string, xp])),
        new Map(
          SKILLS.flatMap((name) => {
            const xp = all.skills.get(name);
            return xp === undefined ? [] : [[name as string, xp]];
          }),
        ),
      );
      assert.deepStrictEqual(
        found.quests.map(({ id, state }) => [id, state]),
        byId(all.quests, NOT_STARTED),
      );
      assert.deepStrictEqual(
        found.achievementDiaryTiers.map(
          ({ areaId, tierIndex, completedCount }) => [
            areaId * 10 + tierIndex,
            completedCount,
          ],
        ),
        byId(all.diaries),
      );
      assert.deepStrictEqual(
        found.items.map(({ id, quantity }) => [id, quantity]),
        byId(all.items, 0),
      );
      assert.deepStrictEqual(
        found.combatAchievementTiers.map(({ id, completedCount }) => [
          id,
          completedCount,
        ]),
        byId(all.combat),
      );
    }).pipe(onOwnDatabase),
  { arbitrary: { runs: 30 }, timeout: 60_000 },
);
