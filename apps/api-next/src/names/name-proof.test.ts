import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";

import { Timestamp } from "@runeprofile/database";
import { insert } from "@runeprofile/database/testing";
import { HARDCORE_MAIN_ACCOUNT_TYPE_ID } from "@runeprofile/runescape/account-types";
import { SKILLS } from "@runeprofile/runescape/skills";

import { accountIdOf } from "../testing/rows.ts";
import { ME, TestLayer, World } from "../testing/world.ts";
import { NameProof } from "./name-proof.ts";

const HOLDER = accountIdOf("holder");

const ENTRY = {
  Overall: 2_000_000,
  Attack: 1_000_000,
  Cooking: 1_000_000,
  Sailing: -1,
};
const OWNER = { Attack: 1_010_000, Cooking: 1_000_000, Sailing: 50 };
const BEHIND = { Attack: 100_000, Cooking: 100_000 };
const AHEAD = { Attack: 5_000_000, Cooking: 100_000 };

type Numbers = { readonly [skill: string]: number };

interface Case {
  readonly idleDays?: number;
  readonly claimant?: Numbers;
  readonly holder?: Numbers;
  readonly hiscores?: Numbers | null | "down";
  /** Wise Old Man knows that someone took this name so many days ago. */
  readonly change?: { readonly newName: string; readonly days: number | null };
  readonly accountType?: number;
  readonly holderAccountType?: number;
}

const daysAgo = (days: number) =>
  Effect.map(DateTime.now, (now) =>
    DateTime.subtract(now, { hours: days * 24 }),
  );

const check = Effect.fnUntraced(function* ({
  idleDays = 20,
  claimant = OWNER,
  holder = BEHIND,
  hiscores = ENTRY,
  change,
  accountType = 0,
  holderAccountType = 0,
}: Case) {
  const world = yield* World;
  world.hiscores =
    hiscores === "down" || hiscores === null ? hiscores : { skills: hiscores };
  world.nameChanges = change
    ? [
        {
          oldName: "Old",
          newName: change.newName,
          resolvedAt:
            change.days === null
              ? null
              : DateTime.formatIso(yield* daysAgo(change.days)),
        },
      ]
    : null;
  yield* insert("accounts", { id: HOLDER, username: "Holder", accountType: 0 });
  yield* insert("player_skills", {
    accountId: HOLDER,
    xp: SKILLS.map((name) => holder[name] ?? -1),
  });
  const nameProof = yield* NameProof;
  const idle = DateTime.formatIso(yield* daysAgo(idleDays));
  const isOwner = nameProof.isOwner(
    "New Name",
    { id: ME, accountType, skills: claimant },
    {
      id: HOLDER,
      username: "New Name",
      pendingUsername: null,
      accountType: holderAccountType,
      updatedAt: Timestamp.Timestamp.make(idle.slice(0, 19).replace("T", " ")),
    },
  );
  return { isOwner, asked: world.asked, kv: world.kv };
});

describe("proof that a name is someone's", () => {
  const test = (
    name: string,
    options: Case,
    expected: { readonly isOwner: boolean },
  ) =>
    it.effect(name, () =>
      Effect.gen(function* () {
        const { isOwner } = yield* check(options);
        assert.strictEqual(yield* isOwner, expected.isOwner);
      }).pipe(Effect.provide(TestLayer)),
    );

  test(
    "is XP that the hiscores don't have",
    { idleDays: 2, holder: AHEAD },
    { isOwner: true },
  );
  test(
    "is a name change since the last sync",
    { idleDays: 2, change: { newName: "new_name", days: 1 } },
    { isOwner: true },
  );
  test(
    "isn't a name change before it",
    { idleDays: 2, change: { newName: "New Name", days: 10 } },
    { isOwner: false },
  );
  test(
    "isn't a name change that nobody approved",
    { idleDays: 2, change: { newName: "New Name", days: null } },
    { isOwner: false },
  );
  test(
    "isn't a change into another name",
    { idleDays: 2, change: { newName: "Other", days: 1 } },
    { isOwner: false },
  );
  test(
    "isn't the hiscores alone, for 14 days",
    { idleDays: 13 },
    { isOwner: false },
  );
  test("is the hiscores alone after that", { idleDays: 15 }, { isOwner: true });
  test(
    "isn't there for someone who has other XP",
    { claimant: BEHIND },
    { isOwner: false },
  );
  test(
    "isn't there when the XP is that of the other one too",
    { holder: OWNER },
    { isOwner: false },
  );
  test("isn't there without hiscores", { hiscores: null }, { isOwner: false });
  test(
    "isn't there without ranked skills",
    { hiscores: { Attack: -1 } },
    { isOwner: false },
  );
  test(
    "isn't there while the hiscores are down",
    { hiscores: "down" },
    { isOwner: false },
  );
  test(
    "isn't there for a player of the Hardcore Worlds",
    { accountType: HARDCORE_MAIN_ACCOUNT_TYPE_ID },
    { isOwner: false },
  );
  test(
    "isn't there against one of them either",
    { holderAccountType: HARDCORE_MAIN_ACCOUNT_TYPE_ID },
    { isOwner: false },
  );

  it.effect("isn't looked for when the other one just played", () =>
    Effect.gen(function* () {
      const { isOwner, asked } = yield* check({ idleDays: 0.5, holder: AHEAD });
      assert.isFalse(yield* isOwner);
      assert.deepStrictEqual(asked, []);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("doesn't need Wise Old Man when the hiscores say enough", () =>
    Effect.gen(function* () {
      const { isOwner, asked } = yield* check({ idleDays: 2, holder: AHEAD });
      assert.isTrue(yield* isOwner);
      assert.strictEqual(asked.length, 1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("isn't looked for again right away", () =>
    Effect.gen(function* () {
      const { isOwner, asked, kv } = yield* check({ claimant: BEHIND });
      assert.isFalse(yield* isOwner);
      assert.isFalse(yield* isOwner);
      assert.strictEqual(asked.length, 1);
      assert.deepStrictEqual(
        [...kv],
        [[`name-check:${ME}:new name`, "claimant-mismatch"]],
      );
    }).pipe(Effect.provide(TestLayer)),
  );
});
