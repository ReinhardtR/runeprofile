import { Schema, SchemaGetter } from "effect";

import { AccountId } from "@runeprofile/domain/account";

import { isStorable } from "../paging.ts";

/** Some plugins send a name as it is in the chat, like `<img=22>Example`. */
export const Username = Schema.String.check(
  // Looking for the ends of the tags in a very long one takes seconds.
  Schema.isMaxLength(200),
).pipe(
  Schema.decodeTo(
    Schema.Trim.check(
      Schema.isMinLength(1),
      Schema.isMaxLength(12),
      isStorable,
    ),
    {
      decode: SchemaGetter.transform((name) => name.replace(/<[^>]*>/g, "")),
      encode: SchemaGetter.passthrough(),
    },
  ),
);

/**
 * What the plugin makes of account number 0. Private servers give that number to
 * all their players, who would share one profile.
 */
const ACCOUNT_ZERO = "tlifxqsNyCzxIJnRwtQKuZToQQw=";

/** A player's id, from the plugin. */
export const AccountIdParam = Schema.Trim.check(
  Schema.isBetweenLength(28, 28),
  isStorable,
  Schema.makeFilter(
    (id) => id !== ACCOUNT_ZERO || "Private servers are not supported",
  ),
).pipe(Schema.decodeTo(AccountId));
