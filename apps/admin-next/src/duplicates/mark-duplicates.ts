import { Array, Option, Order, Schema } from "effect";

import type { SavedActivity } from "../activities/activities-api.ts";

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

const oldestFirst = Order.mapInput(
  Order.String,
  ({ createdAt }: SavedActivity) => createdAt,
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

/** All but the oldest of the same, and those that can't be true. */
export const markDuplicates = (
  activities: ReadonlyArray<SavedActivity>,
): ReadonlyArray<string> => {
  const repeated = Object.values(
    Array.groupBy(Array.sort(activities, oldestFirst), contentOf),
  ).flatMap((same) => same.slice(1));
  const maxedInADay = Object.values(
    Array.groupBy(
      activities.filter((activity) => Option.isSome(read99(activity))),
      dayOf,
    ),
  ).filter(
    (day) => Array.dedupe(day.map(contentOf)).length === SKILLS_99.length,
  );
  return Array.dedupe([...repeated, ...maxedInADay.flat()].map(({ id }) => id));
};
