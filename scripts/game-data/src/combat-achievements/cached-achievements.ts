import { Console, Effect, Option, Order } from "effect";

import { GameCache, type Values } from "../cache/game-cache.ts";
import { numberAt, numbersIn, textAt } from "../cache/values.ts";
import { SourceError } from "../platform/source-error.ts";

const TIER_ENUMS = [
  [1, 3981], // Easy
  [2, 3982], // Medium
  [3, 3983], // Hard
  [4, 3984], // Elite
  [5, 3985], // Master
  [6, 3986], // Grandmaster
] as const;
const MONSTERS_ENUM = 3971;
const TYPES_ENUM = 3969;
/** What the game's "Bosses" view lists. */
const BOSSES_ENUM = 3987;
const BOSS_MONSTER = 1315;

const TASK_INDEX = 1306;
const TASK_NAME = 1308;
const TASK_DESCRIPTION = 1309;
const TASK_TYPE = 1311;
const TASK_MONSTER = 1312;
/** The game hides a task from Group Ironman groups up to this size. */
const TASK_GIM_EXEMPT_MAX_GROUP_SIZE = 1425;

export interface CachedTask {
  readonly index: number;
  readonly tierId: number;
  readonly name: string;
  readonly description: string;
  readonly type: string;
  readonly monster: string;
  readonly gimExemptMaxGroupSize?: number;
}

export interface CachedAchievements {
  readonly tasks: ReadonlyArray<CachedTask>;
  readonly bosses: ReadonlyArray<string>;
  /** Task 0 is bit 0 of the first one, task 32 bit 0 of the second. */
  readonly varps: ReadonlyArray<number>;
}

const namesIn = (values: Values) =>
  new Map(
    [...values].flatMap(([id, name]) =>
      typeof name === "string" ? [[id, name] as const] : [],
    ),
  );

const withoutApostrophes = (name: string) => name.replaceAll("'", "");

export const sortBosses = (names: Iterable<string>): ReadonlyArray<string> =>
  [...names].sort((a, b) =>
    withoutApostrophes(a).localeCompare(withoutApostrophes(b), "en"),
  );

/** The variables that hold which tasks are done, in the order of their name. */
export const completionVarps = (
  names: ReadonlyMap<number, string>,
): ReadonlyArray<number> | string => {
  const found = [...names]
    .flatMap(([id, name]) => {
      const position = /^ca_task_completed_(\d+)$/.exec(name)?.[1];
      return position ? [{ id, position: Number(position) }] : [];
    })
    .sort((a, b) => a.position - b.position);
  if (found.length === 0) {
    return "no ca_task_completed_* varplayers, did their names move?";
  }
  const gap = found.findIndex(({ position }, i) => position !== i);
  if (gap !== -1) {
    return `combat achievement varps are not contiguous at ${gap} (found ${found[gap]?.position})`;
  }
  return found.map(({ id }) => id);
};

export const readCachedAchievements = Effect.fn("readCachedAchievements")(
  function* () {
    const cache = yield* GameCache;

    const readNames = Effect.fnUntraced(function* (list: number) {
      const found = yield* cache.enum(list);
      return Option.map(found, namesIn);
    });

    const monsters = yield* readNames(MONSTERS_ENUM);
    if (Option.isSome(monsters)) {
      yield* Console.log(
        `Loaded ${monsters.value.size} monster categories from enum ${MONSTERS_ENUM}`,
      );
    }
    const monsterName = (id: number | undefined) =>
      id === undefined || id < 0
        ? undefined
        : Option.getOrUndefined(monsters)?.get(id);

    const types = yield* readNames(TYPES_ENUM);
    if (Option.isSome(types)) {
      const all = [...types.value].map(([id, name]) => `${id}=${name}`);
      yield* Console.log(
        `Loaded ${all.length} task types from enum ${TYPES_ENUM}: ${all.join(", ")}`,
      );
    }

    const bosses = new Set<string>();
    const bossList = yield* cache.enum(BOSSES_ENUM);
    if (Option.isSome(bossList)) {
      for (const id of numbersIn(bossList.value)) {
        const boss = yield* cache.struct(id);
        if (Option.isNone(boss)) continue;
        const name = monsterName(numberAt(boss.value, BOSS_MONSTER));
        if (name) bosses.add(name);
      }
      yield* Console.log(
        `Loaded ${bosses.size} bosses from enum ${BOSSES_ENUM}`,
      );
    }

    const readTask = Effect.fnUntraced(function* (tierId: number, id: number) {
      const task = yield* cache.struct(id);
      if (Option.isNone(task)) {
        yield* Console.error(`Failed to load task struct ${id}`);
        return [];
      }
      const name = textAt(task.value, TASK_NAME);
      const index = numberAt(task.value, TASK_INDEX);
      if (name === undefined || index === undefined) {
        yield* Console.error(
          `Missing data for struct ${id}: name=${name}, varpIndex=${index}`,
        );
        return [];
      }
      const type = numberAt(task.value, TASK_TYPE);
      const exempt = numberAt(task.value, TASK_GIM_EXEMPT_MAX_GROUP_SIZE);
      return [
        {
          index,
          tierId,
          name,
          description: textAt(task.value, TASK_DESCRIPTION) ?? "",
          type: Option.getOrUndefined(types)?.get(type ?? -1) ?? "Unknown",
          monster: monsterName(numberAt(task.value, TASK_MONSTER)) ?? "Unknown",
          ...(exempt !== undefined && { gimExemptMaxGroupSize: exempt }),
        },
      ];
    });

    const tasks: Array<CachedTask> = [];
    for (const [tierId, list] of TIER_ENUMS) {
      const tier = yield* cache.enum(list);
      if (Option.isNone(tier)) {
        yield* Console.error(`Failed to load tier enum ${list}`);
        continue;
      }
      const ids = numbersIn(tier.value);
      yield* Console.log(
        `Tier ${tierId}: Found ${ids.length} tasks (enum ${list})`,
      );
      for (const id of ids) tasks.push(...(yield* readTask(tierId, id)));
    }
    tasks.sort(Order.mapInput(Order.Number, ({ index }) => index));
    for (const [i, task] of tasks.entries()) {
      if (i > 0 && task.index === tasks[i - 1]?.index) {
        yield* Console.error(
          `Duplicate varp index: ${task.index} (${task.name})`,
        );
      }
    }

    const varps = completionVarps(yield* cache.varplayerNames);
    if (typeof varps === "string") {
      return yield* new SourceError({ source: "Game cache", problem: varps });
    }
    return { tasks, bosses: sortBosses(bosses), varps };
  },
);
