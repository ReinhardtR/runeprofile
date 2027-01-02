import { Array, Option, Order } from "effect";
import type { Query } from "effect/ui";

import type { GroupMember } from "@runeprofile/contract/site/groups";
import {
  type CollectionLogPage,
  getHiscoreKillCounts,
} from "@runeprofile/runescape/collection-log";

import type { GetGroupHiscores } from "./queries.ts";

/** What one member adds to a total. */
export interface Share {
  readonly username: string;
  /** Null when we don't know it. */
  readonly count: number | null;
}

const alphabetically = Order.make<string>((a, b) => {
  const order = a.localeCompare(b);
  return order < 0 ? -1 : order > 0 ? 1 : 0;
});

type Members = ReadonlyArray<
  Pick<GroupMember, "username" | "items" | "defaultClogPage">
>;

/** One log with everything the members have. */
export const sharedItems = (members: Members) => {
  const quantities = new Map<number, number>();
  for (const { id, quantity } of members.flatMap(({ items }) => items)) {
    quantities.set(id, (quantities.get(id) ?? 0) + quantity);
  }
  return [...quantities].map(([id, quantity]) => ({
    id,
    quantity,
    name: "",
    createdAt: "",
  }));
};

/** Who has an item. Nothing when nobody does. */
export const itemShares = (
  members: Members,
  id: number,
): ReadonlyArray<Share> | undefined => {
  const shares = members.flatMap(({ username, items }) => {
    const count = items.find((item) => item.id === id)?.quantity ?? 0;
    return count > 0 ? [{ username, count }] : [];
  });
  return shares.length > 0
    ? Array.sortWith(shares, ({ username }) => username, alphabetically)
    : undefined;
};

/** What the page counts, for every member on their hiscores. */
export const killCountShares = (
  page: CollectionLogPage,
  hiscores: Query.Success<typeof GetGroupHiscores>,
) => {
  const usernames = Array.sort(Object.keys(hiscores), alphabetically);
  return getHiscoreKillCounts(page).map(([name, label]) => ({
    label,
    shares: usernames.map((username): Share => {
      const theirs = hiscores[username];
      if (!theirs) return { username, count: null };
      const found = theirs.activities.find((one) => one.name === name);
      return { username, count: Math.max(found?.score ?? 0, 0) };
    }),
  }));
};

/** The value there is most of. The first to get there wins a tie. */
export const mostCommon = <A>(
  values: ReadonlyArray<A>,
  keyOf: (value: A) => string,
) => {
  const counts = new Map<string, number>();
  let most: { readonly value: A; readonly count: number } | undefined;
  for (const value of values) {
    const count = (counts.get(keyOf(value)) ?? 0) + 1;
    counts.set(keyOf(value), count);
    if (!most || count > most.count) most = { value, count };
  }
  return most?.value;
};

/** The page most members open their own log on. */
export const favoritePage = (members: Members) =>
  mostCommon(
    Array.sort(
      members.flatMap(({ defaultClogPage }) =>
        Option.toArray(Option.fromNullOr(defaultClogPage)),
      ),
      alphabetically,
    ),
    (page) => page,
  );
