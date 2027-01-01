import { Schema } from "effect";
import { Query } from "effect/ui";

import { EditableAccount } from "@runeprofile/contract/admin-rpc";
import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { Support } from "@runeprofile/domain/perks";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import { Timestamp } from "../api/timestamp.ts";

export const AccountsTag = Query.Tag("accounts");

export const Perk = Schema.Literals([
  "isEarlySupporter",
  "hasFreeClanPerks",
  "isClanEditor",
]);
export type Perk = typeof Perk.Type;

/** Who has a name that someone else plays with now. */
export const Holder = Schema.Struct({
  username: Schema.String,
  updatedAt: Timestamp,
  idleDays: Schema.Finite,
  isStale: Schema.Boolean,
});
export interface Holder extends Schema.Schema.Type<typeof Holder> {}

/** The name they have in the game. Without a holder it is free. */
export const WantedName = Schema.Struct({
  name: Schema.String,
  holder: Schema.NullOr(Holder),
});
export interface WantedName extends Schema.Schema.Type<typeof WantedName> {}

export const Account = Schema.Struct({
  ...EditableAccount.fields,
  username: Schema.String,
  id: AccountId,
  accountType: StoredAccountType,
  /** Of someone who is banned, and whose profile is hidden. */
  bannedName: Schema.NullOr(Schema.String),
  /** Their next sync sends everything again. */
  isResyncQueued: Schema.Boolean,
  /** What is new in their next full log isn't news. */
  isLogQuiet: Schema.Boolean,
  perks: Schema.Array(Perk),
  /** With what they picked, also when it doesn't show anymore. */
  support: Schema.NullOr(Support),
  createdAt: Timestamp,
  updatedAt: Timestamp,
  wantedName: Schema.NullOr(WantedName),
});
export interface Account extends Schema.Schema.Type<typeof Account> {}

const LONGEST_NAME = 12;

/** Or else a search is for a name. */
export const isPartOfId = (term: string): boolean =>
  term.length > LONGEST_NAME && !isPlaceholderUsername(term);

/**
 * As the database finds them. The answer to an earlier text stays until the
 * next one is there, and can have others.
 */
export const isFoundBy = (
  typed: string,
  { bannedName, id, username }: Pick<Account, "bannedName" | "id" | "username">,
): boolean => {
  const term = typed.trim();
  if (isPartOfId(term)) return id.startsWith(term);
  return [username, bannedName].some((name) =>
    name?.toLowerCase().includes(term.toLowerCase()),
  );
};
