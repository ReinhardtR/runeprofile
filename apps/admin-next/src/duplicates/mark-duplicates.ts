import { Array, Option, Order, Schema } from "effect";

import type { SavedActivity } from "../activities/activities-api.ts";

type Activities = ReadonlyArray<SavedActivity>;

/** Private servers give all of these at once. */
const SKILLS_99 = [
  "Attack",
  "Construction",
  "Defence",
  "Hitpoints",
  "Magic",
  "Prayer",
  "Ranged",
  "Smithing",
  "Strength",
];

const oldestFirst = Order.combine(
  Order.mapInput(Order.String, ({ createdAt }: SavedActivity) => createdAt),
  Order.mapInput(Order.String, ({ id }: SavedActivity) => id),
);

const isObject = Schema.is(Schema.Record(Schema.String, Schema.Json));

/** The same for the same data, as Postgres compares it. */
const contentOf = ({ data, type }: SavedActivity) =>
  JSON.stringify([
    type,
    isObject(data)
      ? Object.entries(data).sort(([a], [b]) => Order.String(a, b))
      : data,
  ]);

const read99 = Schema.decodeUnknownOption(
  Schema.Struct({
    type: Schema.Literal("level_up"),
    data: Schema.Struct({
      name: Schema.Literals(SKILLS_99),
      level: Schema.Literal(99),
    }),
  }),
);

const dayOf = ({ createdAt }: SavedActivity) => createdAt.slice(0, 10);

/** All but the oldest of the same. */
export const repeatedIn = (activities: Activities): ReadonlyArray<string> =>
  Object.values(
    Array.groupBy(Array.sort(activities, oldestFirst), contentOf),
  ).flatMap((same) => same.slice(1).map(({ id }) => id));

const allNineInADay = (activities: Activities): Activities =>
  Object.values(
    Array.groupBy(
      activities.filter((activity) => Option.isSome(read99(activity))),
      dayOf,
    ),
  )
    .filter(
      (day) => Array.dedupe(day.map(contentOf)).length === SKILLS_99.length,
    )
    .flat();

/** Why a person has to look at it. A real player can do these too. */
export const signsOfPrivateServer = (activities: Activities): string | null =>
  activities.some(({ type }) => type === "maxed")
    ? "was maxed"
    : allNineInADay(activities).length > 0
      ? "got nine 99s in a day"
      : null;

/** What is there again, and what can't be true if it is a private server. */
export const markDuplicates = (activities: Activities): ReadonlyArray<string> =>
  Array.dedupe([
    ...repeatedIn(activities),
    ...allNineInADay(activities).map(({ id }) => id),
  ]);
