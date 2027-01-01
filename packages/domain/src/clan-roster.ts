import { Schema } from "effect";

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
