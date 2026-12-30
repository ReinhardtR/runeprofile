import { Effect, Layer, Option } from "effect";

import {
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_TABS,
} from "@runeprofile/runescape/collection-log";
import {
  COMBAT_ACHIEVEMENT_BOSSES,
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_TASK_TYPES,
  COMBAT_ACHIEVEMENT_VARPS,
} from "@runeprofile/runescape/combat-achievements";
import { QUESTS, QuestType } from "@runeprofile/runescape/quests";

import { type CacheItem, GameCache, type Values } from "../cache/game-cache.ts";
import { OUR_ITEMS } from "../collection-log/cached-log.ts";
import type { Item } from "../icons/render/items.ts";
import { SourceError } from "../platform/source-error.ts";

export const plainItem: Item = {
  id: 0,
  name: "null",
  inventoryModel: -1,
  zoom2d: 2000,
  xan2d: 0,
  yan2d: 0,
  zan2d: 0,
  offsetX2d: 0,
  offsetY2d: 0,
  resizeX: 128,
  resizeY: 128,
  resizeZ: 128,
  ambient: 0,
  contrast: 0,
  recolorFrom: [],
  recolorTo: [],
  retextureFrom: [],
  retextureTo: [],
  stackVariantItems: [],
  stackVariantQuantities: [],
  noteLinkedItem: -1,
  noteTemplate: -1,
  noted2: -1,
  noted3: -1,
  placeholderLinkedItem: -1,
  placeholderTemplate: -1,
};

export const makeItem = (item: Partial<CacheItem>): CacheItem => ({
  ...plainItem,
  isTradeable: true,
  wearpos1: -1,
  ...item,
});

const listOf = (values: Iterable<string | number>): Values =>
  new Map([...values].map((value, i) => [i, value]));

/** A game that has exactly what this repository says it has. */
export const ourGame = () => {
  const enums = new Map<number, Values>();
  const structs = new Map<number, Values>();
  let nextId = 100_000;
  const addTo = (all: Map<number, Values>, values: Values) => {
    all.set(++nextId, values);
    return nextId;
  };

  enums.set(
    2102,
    listOf(
      COLLECTION_LOG_TABS.map(({ name, pages }) => {
        const list = pages.map((page) =>
          addTo(
            structs,
            new Map<number, string | number>([
              [689, page.name],
              [690, addTo(enums, listOf(page.items))],
            ]),
          ),
        );
        return addTo(
          structs,
          new Map<number, string | number>([
            [682, name],
            [683, addTo(enums, listOf(list))],
          ]),
        );
      }),
    ),
  );

  const monsters = [
    ...new Set([
      ...COMBAT_ACHIEVEMENT_TASKS.map(({ monster }) => monster),
      ...COMBAT_ACHIEVEMENT_BOSSES,
    ]),
  ];
  enums.set(3971, listOf(monsters));
  enums.set(3969, listOf(COMBAT_ACHIEVEMENT_TASK_TYPES));
  enums.set(
    3987,
    listOf(
      COMBAT_ACHIEVEMENT_BOSSES.map((name) =>
        addTo(structs, new Map([[1315, monsters.indexOf(name)]])),
      ),
    ),
  );
  for (const tier of [1, 2, 3, 4, 5, 6]) {
    const tasks = COMBAT_ACHIEVEMENT_TASKS.filter(
      ({ tierId }) => tierId === tier,
    );
    enums.set(
      3980 + tier,
      listOf(
        tasks.map((task) =>
          addTo(
            structs,
            new Map<number, string | number | undefined>([
              [1306, task.index],
              [1308, task.name],
              [1309, task.description],
              [1311, COMBAT_ACHIEVEMENT_TASK_TYPES.indexOf(task.type)],
              [1312, monsters.indexOf(task.monster)],
              [1425, task.gimExemptMaxGroupSize],
            ]),
          ),
        ),
      ),
    );
  }

  const quests: Array<{
    readonly id: number;
    readonly columns: ReadonlyMap<number, string | number>;
  }> = QUESTS.map(({ id, name, points, difficulty, type }) => ({
    id,
    columns: new Map<number, string | number>([
      [2, name],
      [3, 1],
      [4, type === QuestType.MINI ? 1 : 0],
      [5, type === QuestType.MEMBERS ? 1 : 0],
      [6, difficulty],
      [17, points],
    ]),
  }));

  return { enums, structs, quests };
};

type Game = ReturnType<typeof ourGame>;

export const layerGame = ({ enums, structs, quests }: Game) =>
  Layer.mock(GameCache, {
    enum: (id) => Effect.succeed(Option.fromUndefinedOr(enums.get(id))),
    struct: (id) => Effect.succeed(Option.fromUndefinedOr(structs.get(id))),
    rows: () => Effect.succeed(quests),
    varplayerNames: Effect.succeed(
      new Map(
        COMBAT_ACHIEVEMENT_VARPS.map((id, i) => [id, `ca_task_completed_${i}`]),
      ),
    ),
    item: (id) => {
      const name = COLLECTION_LOG_ITEMS[OUR_ITEMS.get(id) ?? id];
      return Effect.succeed(
        name === undefined
          ? Option.none()
          : Option.some(makeItem({ id, name })),
      );
    },
  });

/** The struct with this text in it, to change something in the game. */
export const findStruct = ({ structs }: Game, text: string) => {
  const found = [...structs].find(([, values]) =>
    [...values.values()].includes(text),
  );
  if (!found) throw new Error(`Nothing is called ${text}`);
  const [id, values] = found;
  return {
    values,
    set: (key: number, value: string | number) =>
      structs.set(id, new Map(values).set(key, value)),
  };
};

const isDown = Effect.fail(
  new SourceError({ source: "Game cache", problem: "status 503" }),
);

export const layerGameDown = Layer.mock(GameCache, {
  enum: () => isDown,
  struct: () => isDown,
  rows: () => isDown,
  varplayerNames: isDown,
  item: () => isDown,
});
