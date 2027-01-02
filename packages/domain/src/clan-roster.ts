import { Array, Schema } from "effect";

/** The game treats these the same, and not every client sends the same one. */
export const nameKey = (name: string) =>
  name
    .replace(/[\u00a0_-]/g, " ")
    .trim()
    .toLowerCase();

export const RosterMember = Schema.Struct({
  name: Schema.String,
  rank: Schema.Finite,
  /** Like `2026-12-24`, in UTC. */
  joinedOn: Schema.NullOr(Schema.String),
});
export interface RosterMember extends Schema.Schema.Type<typeof RosterMember> {}

/** How the clan calls a rank, by its number. */
export const RosterTitles = Schema.Record(
  Schema.String,
  Schema.Struct({ icon: Schema.Finite, title: Schema.String }),
);
export type RosterTitles = typeof RosterTitles.Type;

const GAPS = [" ", "\u00a0", "_", "-"];
/** Each one more is four times as many spellings, and names rarely have two. */
const MAX_MIXED_GAPS = 3;

const mixesOf = (key: string): ReadonlyArray<string> => {
  const [first = "", ...rest] = key.split(" ");
  if (rest.length > MAX_MIXED_GAPS) {
    return GAPS.map((gap) => key.replaceAll(" ", gap));
  }
  return rest.reduce<ReadonlyArray<string>>(
    (starts, part) =>
      starts.flatMap((start) => GAPS.map((gap) => start + gap + part)),
    [first],
  );
};

/**
 * How a name can be written in the database, for a query that uses an index.
 * Also like it is here: it can start or end with a gap, or mix many.
 */
export const spellingsOf = (name: string): ReadonlyArray<string> =>
  Array.dedupe([
    name.replaceAll("\u00a0", " ").toLowerCase(),
    ...mixesOf(nameKey(name)),
  ]);
