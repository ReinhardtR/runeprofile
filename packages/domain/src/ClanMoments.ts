import { Array, Number, Order, Schema } from "effect";

import { getItemDropRates } from "@runeprofile/runescape/drop-luck";
import { isPet } from "@runeprofile/runescape/pets";

import { AccountId } from "./Account.ts";
import { Activity, droppedItemNameOf, itemNameOf } from "./Activity.ts";
import { ClanMember } from "./Clan.ts";

const event = <Fields extends Schema.Struct.Fields>(
  activity: Schema.Struct<Fields>,
) =>
  Schema.Struct({
    id: Schema.String,
    accountId: AccountId,
    /** Milliseconds since the epoch. */
    at: Schema.Finite,
    ...activity.fields,
  });

/** An activity that can win. */
export const MomentEvent = Schema.Union([
  event(Activity.cases.valuable_drop),
  event(Activity.cases.new_item_obtained),
  event(Activity.cases.pet_obtained),
]).pipe(Schema.toTaggedUnion("type"));
export type MomentEvent = typeof MomentEvent.Type;

// JSON leaves out a name we don't know.
const itemName = Schema.optional(Schema.String);

/** A standout of the week. The item is the one to show. */
export const ClanMoment = Schema.Union([
  Schema.Struct({
    kind: Schema.tag("biggest_drop"),
    member: ClanMember,
    /** In gp. */
    value: Schema.Finite,
    itemId: Schema.Finite,
    itemName,
  }),
  Schema.Struct({
    kind: Schema.tag("rarest_drop"),
    member: ClanMember,
    /** The x in a chance of 1/x. */
    value: Schema.Finite,
    itemId: Schema.Finite,
    itemName,
  }),
  Schema.Struct({
    kind: Schema.tag("most_money"),
    member: ClanMember,
    /** Of all their drops, in gp. */
    value: Schema.Finite,
    dropCount: Schema.Finite,
    /** Highest value first. */
    drops: Schema.Array(
      Schema.Struct({
        itemId: Schema.Finite,
        itemName,
        value: Schema.Finite,
      }),
    ),
    itemId: Schema.Finite,
  }),
  Schema.Struct({
    kind: Schema.tag("new_pet"),
    member: ClanMember,
    itemId: Schema.Finite,
    itemName,
  }),
  Schema.Struct({
    kind: Schema.tag("most_log_slots"),
    member: ClanMember,
    value: Schema.Finite,
    itemId: Schema.Finite,
    /** Rarest first. */
    itemIds: Schema.Array(Schema.Finite),
  }),
]).pipe(Schema.toTaggedUnion("kind"));
export type ClanMoment = typeof ClanMoment.Type;

/** Anything more common isn't worth calling rare. */
const MIN_RARITY = 100;

/** Kills per drop at the item's easiest source, or 0 when that isn't known. */
const rarityOf = (itemId: number) => {
  const rates = (getItemDropRates(itemId)?.sources ?? [])
    .filter((source) => source.perUnique !== true)
    .map((source) => source.oneIn);
  return Array.isArrayNonEmpty(rates) ? Array.min(rates, Order.Number) : 0;
};

/** The first one with the highest score. */
const top = <A>(list: ReadonlyArray<A>, score: (item: A) => number) =>
  Array.isReadonlyArrayNonEmpty(list)
    ? Array.max(list, Order.mapInput(Order.Number, score))
    : undefined;

const highestFirst = Order.flip(Order.Number);

const byMember = <A extends MomentEvent>(events: ReadonlyArray<A>) =>
  Object.values(Array.groupBy(events, (event) => event.accountId)).map(
    (theirs) => ({ accountId: theirs[0].accountId, events: theirs }),
  );

/**
 * The winners among these events, most interesting first. One member can win
 * more than once. On a tie the first event wins, so pass the newest first.
 * Someone who left the clan can't win.
 */
export const pickClanMoments = (
  events: ReadonlyArray<MomentEvent>,
  members: ReadonlyMap<AccountId, ClanMember>,
): ReadonlyArray<ClanMoment> => {
  const { guards } = MomentEvent;
  const present = events.filter((event) => members.has(event.accountId));
  const drops = present.filter(guards.valuable_drop);
  const slots = present.filter(guards.new_item_obtained);
  const pets = [
    ...present
      .filter(guards.pet_obtained)
      .filter((event) => event.data.count === 1),
    // Not every first pet has a pet event of its own, so its slot counts too.
    ...slots.filter((event) => isPet(event.data.itemId)),
  ];

  const won = <Winner extends { readonly accountId: AccountId }>(
    winner: Winner | undefined,
    toMoment: (winner: Winner, member: ClanMember) => ClanMoment,
  ) => {
    const member = winner && members.get(winner.accountId);
    return winner && member ? [toMoment(winner, member)] : [];
  };

  return [
    ...won(
      top(drops, (event) => event.data.value),
      ({ data: { itemId, value } }, member) => ({
        kind: "biggest_drop",
        member,
        value,
        itemId,
        itemName: droppedItemNameOf(itemId),
      }),
    ),
    ...won(
      top(
        [...slots, ...drops].filter(
          ({ data }) =>
            !isPet(data.itemId) && rarityOf(data.itemId) >= MIN_RARITY,
        ),
        (event) => rarityOf(event.data.itemId),
      ),
      ({ data: { itemId } }, member) => ({
        kind: "rarest_drop",
        member,
        value: Math.round(rarityOf(itemId)),
        itemId,
        itemName: itemNameOf(itemId),
      }),
    ),
    ...won(
      top(
        byMember(drops).map(({ accountId, events }) => ({
          accountId,
          value: Number.sumAll(events.map((event) => event.data.value)),
          drops: Array.map(
            Array.sortWith(events, (event) => event.data.value, highestFirst),
            ({ data }) => ({
              itemId: data.itemId,
              itemName: droppedItemNameOf(data.itemId),
              value: data.value,
            }),
          ),
        })),
        (total) => total.value,
      ),
      ({ value, drops }, member) => ({
        kind: "most_money",
        member,
        value,
        dropCount: drops.length,
        drops,
        itemId: drops[0].itemId,
      }),
    ),
    ...won(
      top(pets, (event) => event.at),
      ({ data: { itemId } }, member) => ({
        kind: "new_pet",
        member,
        itemId,
        itemName: itemNameOf(itemId),
      }),
    ),
    ...won(
      top(byMember(slots), (theirs) => theirs.events.length),
      ({ events }, member) => {
        const itemIds = Array.sortWith(
          Array.map(events, (event) => event.data.itemId),
          rarityOf,
          highestFirst,
        );
        return {
          kind: "most_log_slots",
          member,
          value: itemIds.length,
          itemId: itemIds[0],
          itemIds,
        };
      },
    ),
  ];
};
