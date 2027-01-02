import { Number } from "effect";

import { itemNameOf } from "@runeprofile/domain/item-names";
import { itemsOf } from "@runeprofile/domain/player-state";
import { COLLECTION_LOG_ITEM_IDS } from "@runeprofile/runescape/collection-log";

import type { MemberRow } from "./groups-sql.ts";

/** The items that a group has together, and who has them. */
export const groupLogOf = (
  members: ReadonlyArray<Pick<MemberRow, "username" | "items">>,
) => {
  const owners = Map.groupBy(
    members.flatMap(({ username, items }) =>
      itemsOf(items).flatMap(({ id, quantity }) =>
        quantity > 0 ? [{ id, owner: { username, quantity } }] : [],
      ),
    ),
    ({ id }) => id,
  );
  const items = COLLECTION_LOG_ITEM_IDS.flatMap((id) => {
    const members = owners.get(id)?.map(({ owner }) => owner) ?? [];
    return members.length === 0
      ? []
      : [
          {
            id,
            name: itemNameOf(id) ?? "Unknown",
            quantity: Number.sumAll(members.map(({ quantity }) => quantity)),
            members,
          },
        ];
  });
  return {
    obtained: items.length,
    total: COLLECTION_LOG_ITEM_IDS.length,
    items,
  };
};
