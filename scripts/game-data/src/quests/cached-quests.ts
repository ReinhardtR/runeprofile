import { Effect } from "effect";

import {
  type Quest,
  QuestDifficulty,
  QuestType,
} from "@runeprofile/runescape/quests";

import { GameCache, type Values } from "../cache/game-cache.ts";
import { numberAt, textAt } from "../cache/values.ts";
import { SourceError } from "../platform/source-error.ts";

const QUESTS_TABLE = 0;
/** A quest the game has announced is there too, without a real name. */
const RELEASED_COLUMN = 3;
const NAME_COLUMN = 2;
const MINI_COLUMN = 4;
const MEMBERS_COLUMN = 5;
const DIFFICULTY_COLUMN = 6;
const POINTS_COLUMN = 17;
/** Only the parts of Recipe for Disaster have one. We only know the whole. */
const PARENT_COLUMN = 21;

interface Row {
  readonly id: number;
  readonly columns: Values;
}

const isDifficulty = (value: number): value is QuestDifficulty =>
  Object.values<number>(QuestDifficulty).includes(value);

const typeOf = (columns: Values): QuestType => {
  if (numberAt(columns, MINI_COLUMN) === 1) return QuestType.MINI;
  return numberAt(columns, MEMBERS_COLUMN) === 1
    ? QuestType.MEMBERS
    : QuestType.FREE;
};

/** Gives the problem when a quest has something we don't know. */
export const toQuests = (
  rows: ReadonlyArray<Row>,
): ReadonlyArray<Quest> | string => {
  const points = ({ columns }: Row) => numberAt(columns, POINTS_COLUMN) ?? 0;
  const quests: Array<Quest> = [];
  for (const row of rows) {
    const { id, columns } = row;
    if (numberAt(columns, PARENT_COLUMN) !== undefined) continue;
    if (numberAt(columns, RELEASED_COLUMN) === 0) continue;

    const name = textAt(columns, NAME_COLUMN) ?? `Unknown quest ${id}`;
    const difficulty =
      numberAt(columns, DIFFICULTY_COLUMN) ?? QuestDifficulty.NOVICE;
    if (!isDifficulty(difficulty)) {
      return `${name} has the unknown difficulty ${difficulty}`;
    }
    const parts = rows.filter(
      (part) => numberAt(part.columns, PARENT_COLUMN) === id,
    );
    quests.push({
      id,
      name,
      points: [row, ...parts].reduce((sum, part) => sum + points(part), 0),
      difficulty,
      type: typeOf(columns),
    });
  }
  // Fewer means the table is no longer what we think it is.
  if (quests.length < 100) return `only ${quests.length} quests`;
  return quests;
};

export const readCachedQuests = Effect.fn("readCachedQuests")(function* () {
  const quests = toQuests(yield* (yield* GameCache).rows(QUESTS_TABLE));
  if (typeof quests === "string") {
    return yield* new SourceError({ source: "Game cache", problem: quests });
  }
  return quests;
});
