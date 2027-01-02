import { Schema } from "effect";

/** What someone is looking for. */
export const textSearch = { q: Schema.optional(Schema.String) };
