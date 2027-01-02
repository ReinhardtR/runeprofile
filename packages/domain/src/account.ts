import { Schema, SchemaGetter } from "effect";

import { AccountTypes } from "@runeprofile/runescape/account-types";

/** Never leaves the server: whoever has it can sync as that player. */
export const AccountId = Schema.String.pipe(Schema.brand("AccountId")).annotate(
  { identifier: "AccountId" },
);
export type AccountId = typeof AccountId.Type;

export const AccountType = Schema.Struct({
  id: Schema.Finite,
  key: Schema.String,
  name: Schema.String,
}).annotate({ identifier: "AccountType" });
export interface AccountType extends Schema.Schema.Type<typeof AccountType> {}

export const accountTypeOf = (id: number): AccountType =>
  AccountTypes.find((type) => type.id === id) ?? AccountTypes[0];

/** As saved. */
export const StoredAccountType = Schema.Int.pipe(
  Schema.decodeTo(AccountType, {
    decode: SchemaGetter.transform(accountTypeOf),
    encode: SchemaGetter.transform(({ id }: AccountType) => id),
  }),
);
