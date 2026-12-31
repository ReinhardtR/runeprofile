import { insert } from "@runeprofile/database/testing";
import { AccountId } from "@runeprofile/domain/account";

/** Real ids have these characters too. */
export const accountIdOf = (username: string) =>
  AccountId.make(`${username.toLowerCase().padEnd(25, "0")}+/=`);

export const insertAccount = (
  username: string,
  columns: { readonly [column: string]: unknown } = {},
) =>
  insert("accounts", {
    id: accountIdOf(username),
    username,
    accountType: 0,
    clanName: "The Pax",
    clanRank: 1,
    clanIcon: 1,
    clanTitle: "Member",
    ...columns,
  });

export const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
