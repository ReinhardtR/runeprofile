import { Schema } from "effect";

/** Ask for one more than what is shown, to know whether there are more. */
export const SearchFor = Schema.Struct({
  term: Schema.String,
  limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 101 })),
});
export interface SearchFor extends Schema.Schema.Type<typeof SearchFor> {}
