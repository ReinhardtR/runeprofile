import { Effect } from "effect";

import { insert } from "@runeprofile/database/testing";
import { AccountId } from "@runeprofile/domain/Account";

export const accountIdOf = (username: string) =>
  AccountId.make(username.toLowerCase().padEnd(28, "0"));

/** Saves a player in the clan The Pax, unless it says something else. */
export const insertMember = (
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

/** Saves an activity, in the feed of the clan too. */
export const insertActivity = Effect.fnUntraced(function* (activity: {
  readonly id: string;
  readonly by: string;
  readonly at: string;
  readonly type: string;
  readonly data: object;
}) {
  const { id, by, at, type, data } = activity;
  yield* insert("activities", {
    id,
    accountId: accountIdOf(by),
    type,
    data,
    createdAt: at,
  });
  yield* insert("clan_activities", {
    activityId: id,
    clanName: "the pax",
    activityType: type,
    createdAt: at,
  });
});

export const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
