import { assert, describe, it } from "@effect/vitest";

import { AccountId, accountTypeOf } from "./account.ts";
import { type MomentEvent, pickClanMoments } from "./clan-moments.ts";
import type { ClanMember } from "./clan.ts";

const BANDOS_CHESTPLATE = 11832;
const TWISTED_BOW = 20997;
const ABYSSAL_WHIP = 4151;
const BABY_MOLE = 12646;

const alice = AccountId.make("alice");
const bob = AccountId.make("bob");

const member = (username: string): ClanMember => ({
  username,
  accountType: accountTypeOf(0),
  perks: null,
  clan: { rank: 0, icon: 0, title: "Member" },
});
const members = new Map([
  [alice, member("Alice")],
  [bob, member("Bob")],
]);

const drop = (
  accountId: AccountId,
  itemId: number,
  value: number,
): MomentEvent => ({
  id: "",
  accountId,
  at: 0,
  type: "valuable_drop",
  data: { itemId, value },
});
const slot = (accountId: AccountId, itemId: number, at = 0): MomentEvent => ({
  id: "",
  accountId,
  at,
  type: "new_item_obtained",
  data: { itemId },
});
const pet = (accountId: AccountId, count: number, at: number): MomentEvent => ({
  id: "",
  accountId,
  at,
  type: "pet_obtained",
  data: { itemId: BABY_MOLE, count },
});

const pick = (...events: ReadonlyArray<MomentEvent>) =>
  pickClanMoments(events, members);
const winners = (...events: ReadonlyArray<MomentEvent>) =>
  pick(...events).map((moment) => [moment.kind, moment.member.username]);

describe("pickClanMoments", () => {
  it("has nothing to show for a quiet week", () => {
    assert.deepStrictEqual(pick(), []);
  });

  it("separates the biggest drop from the most money", () => {
    const moments = pick(
      drop(alice, ABYSSAL_WHIP, 60),
      drop(bob, TWISTED_BOW, 100),
      drop(alice, TWISTED_BOW, 70),
    );
    assert.deepInclude(moments[0], {
      kind: "biggest_drop",
      member: member("Bob"),
      value: 100,
      itemId: TWISTED_BOW,
      itemName: "Twisted bow",
    });
    assert.deepStrictEqual(moments.at(-1), {
      kind: "most_money",
      member: member("Alice"),
      value: 130,
      dropCount: 2,
      drops: [
        { itemId: TWISTED_BOW, itemName: "Twisted bow", value: 70 },
        { itemId: ABYSSAL_WHIP, itemName: "Abyssal whip", value: 60 },
      ],
      itemId: TWISTED_BOW,
    });
  });

  it("lets the first event win a tie", () => {
    assert.deepStrictEqual(
      winners(
        drop(bob, BANDOS_CHESTPLATE, 5),
        drop(alice, BANDOS_CHESTPLATE, 5),
      ),
      [
        ["biggest_drop", "Bob"],
        ["rarest_drop", "Bob"],
        ["most_money", "Bob"],
      ],
    );
  });

  it("counts a log slot as a drop, but never calls a pet the rarest", () => {
    const moments = pick(
      slot(alice, BABY_MOLE),
      slot(alice, ABYSSAL_WHIP),
      slot(bob, BANDOS_CHESTPLATE),
    );
    assert.deepInclude(
      moments.find((moment) => moment.kind === "rarest_drop"),
      { member: member("Bob"), value: 381, itemName: "Bandos chestplate" },
    );
  });

  it("shows the newest first pet, from its own event or its log slot", () => {
    assert.deepStrictEqual(winners(pet(alice, 1, 1), pet(bob, 2, 2)), [
      ["new_pet", "Alice"],
    ]);
    assert.deepStrictEqual(
      winners(pet(alice, 1, 1), slot(bob, BABY_MOLE, 2))[0],
      ["new_pet", "Bob"],
    );
  });

  it("puts the rarest item first for the most log slots", () => {
    assert.deepInclude(
      pick(
        slot(bob, ABYSSAL_WHIP),
        slot(alice, ABYSSAL_WHIP),
        slot(alice, BABY_MOLE),
      ).at(-1),
      {
        kind: "most_log_slots",
        member: member("Alice"),
        value: 2,
        itemId: BABY_MOLE,
        itemIds: [BABY_MOLE, ABYSSAL_WHIP],
      },
    );
  });

  it("skips someone who left the clan", () => {
    assert.deepStrictEqual(
      winners(
        drop(AccountId.make("left"), ABYSSAL_WHIP, 9),
        drop(bob, ABYSSAL_WHIP, 5),
      )[0],
      ["biggest_drop", "Bob"],
    );
  });
});
