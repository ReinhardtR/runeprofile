import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { AccountId } from "@runeprofile/domain/account";
import type { ClanPageStatus } from "@runeprofile/domain/clan";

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

/** Gives a clan someone who claimed it. */
export const insertClan = Effect.fnUntraced(function* (
  ownerName: string | null = null,
  name = "The Pax",
) {
  const sql = yield* SqlClient.SqlClient;
  const ownerId = ownerName && accountIdOf(ownerName);
  const [clan] = yield* sql<{ readonly id: number }>`
    insert into clans ${sql.insert({ name, ownerId })}
    on conflict (lower(name)) where name_lost_at is null do update
    set owner_id = coalesce(excluded.owner_id, clans.owner_id)
    returning id
  `;
  return clan?.id ?? 0;
});

export const insertStaff = Effect.fnUntraced(function* (
  username: string,
  clanId: number,
) {
  yield* insert("clan_staff", { accountId: accountIdOf(username), clanId });
});

/** Saves the page of a clan, which shows when this player pays for it. */
export const insertLook = Effect.fnUntraced(function* (
  sponsorName: string,
  {
    clanName = "The Pax",
    sponsorId = accountIdOf(sponsorName),
    patreonUserId = null,
    status = "approved",
    ...columns
  }: {
    readonly clanName?: string;
    readonly sponsorId?: string | null;
    readonly patreonUserId?: string | null;
    readonly status?: ClanPageStatus;
    readonly [column: string]: unknown;
  } = {},
) {
  const clanId = yield* insertClan(null, clanName);
  yield* insert("clan_looks", {
    clanId,
    status,
    approvedAt: status === "approved" ? "now" : null,
    ...columns,
  });
  yield* insert("clan_sponsors", { clanId, sponsorId, patreonUserId });
  return clanId;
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
