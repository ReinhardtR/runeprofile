import { Schema } from "effect";

import { AccountType, Clan, Perks } from "./Profile.ts";

export const SearchResult = Schema.Struct({
  username: Schema.String,
  accountType: AccountType,
  clan: Schema.optionalKey(Schema.NullOr(Clan)),
  perks: Schema.NullOr(Perks),
});
export interface SearchResult extends Schema.Schema.Type<typeof SearchResult> {}
