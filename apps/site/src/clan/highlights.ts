import type { ClanMember, ClanMoment } from "@runeprofile/domain/clan";
import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape/collection-log";
import { formatAmount, withCommas } from "@runeprofile/ui/numbers";

import { type Phrase, linked } from "../activities/phrases.ts";

export interface HighlightItem {
  readonly id: number;
  readonly name: string;
  readonly value?: string;
}

/** Something a member did, or who they are, for the clan's stage. */
export interface Highlight {
  readonly title: string;
  readonly member: ClanMember;
  readonly itemId?: number;
  readonly value?: string;
  readonly detail?: Phrase | undefined;
  /** Stands in for the value where there is little room. */
  readonly short?: string | undefined;
  /** Everything it was won with, best first. */
  readonly items?: ReadonlyArray<HighlightItem>;
}

const gold = (value: number) => `${formatAmount(value)} gp`;

export const leaderHighlight = (member: ClanMember): Highlight => ({
  title: member.clan.title,
  member,
});

export const momentHighlight = (moment: ClanMoment): Highlight => {
  const { member, itemId } = moment;
  switch (moment.kind) {
    case "biggest_drop":
      return {
        title: "Biggest drop",
        member,
        itemId,
        value: gold(moment.value),
        detail: moment.itemName && linked(moment.itemName),
      };
    case "rarest_drop":
      return {
        title: "Rarest drop",
        member,
        itemId,
        value: `1/${withCommas(moment.value)}`,
        detail: moment.itemName && linked(moment.itemName),
      };
    case "new_pet":
      return {
        title: "New pet",
        member,
        itemId,
        short: moment.itemName,
        detail: moment.itemName && linked(moment.itemName),
      };
    case "most_money":
      return {
        title: "Most money made",
        member,
        itemId,
        value: gold(moment.value),
        detail: `${moment.dropCount} big ${moment.dropCount === 1 ? "drop" : "drops"}`,
        items: moment.drops.map(({ itemId, itemName, value }) => ({
          id: itemId,
          name: itemName ?? "Unknown item",
          value: gold(value),
        })),
      };
    case "most_log_slots":
      return {
        title: "Most log slots",
        member,
        itemId,
        value: `${moment.value} new`,
        items: moment.itemIds.map((id) => ({
          id,
          name: COLLECTION_LOG_ITEMS[id] ?? "Unknown item",
        })),
      };
  }
};
