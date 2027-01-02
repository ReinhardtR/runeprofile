import { assert, it } from "@effect/vitest";

import { accountTypeOf } from "@runeprofile/domain/account";

import { Timestamp } from "../api/timestamp.ts";
import { accountIdOf } from "../testing/rows.ts";
import type { SentPage } from "./clan-pages-api.ts";
import { canBeApproved, noticesOf } from "./support-text.ts";

const NOW = Timestamp.make("2026-01-01 12:00:00");

const sent = (more: Partial<SentPage> = {}): SentPage => ({
  accountId: accountIdOf("Example"),
  username: "Example",
  bannedName: null,
  accountType: accountTypeOf(0),
  clanName: "The Pax",
  status: "pending",
  logo: null,
  banner: null,
  links: { discord: "https://discord.gg/example" },
  updatedAt: NOW,
  lastSyncedAt: NOW,
  isInClan: true,
  isOwner: true,
  isClanEditor: false,
  patreonTier: "clan",
  hasPatreonClanPage: true,
  hasFreeClanPerks: false,
  memberCount: 5,
  replaces: null,
  otherOwners: [],
  ...more,
});

it("says who sent a page and why that matters, in two lines at most", () => {
  const editor = { isOwner: false, isClanEditor: true };
  assert.deepStrictEqual(noticesOf(sent()), []);
  assert.deepStrictEqual(
    noticesOf(
      sent({ ...editor, otherOwners: ["Ex Owner"], replaces: "Ex Owner" }),
    ),
    [
      "Example sent it, as you let them edit the page. The owner is Ex Owner.",
      "Approving it replaces the page of Ex Owner that is there now.",
    ],
  );
  assert.deepStrictEqual(
    noticesOf(sent({ status: "replaced", replaces: "Ex Owner" })),
    ["Approving it replaces the page of Ex Owner that is there now."],
  );
  assert.deepStrictEqual(
    noticesOf(sent({ otherOwners: ["Ex One", "Ex Two"] })),
    [
      "Example sent it as the owner, but Ex One and Ex Two also say to be the owner.",
      "Find out who is right first.",
    ],
  );
  assert.deepStrictEqual(noticesOf(sent({ isInClan: false, isOwner: false })), [
    "Example sent it, but left the clan, so the page is hidden.",
  ]);
  assert.deepStrictEqual(
    noticesOf(sent({ isOwner: false, status: "approved", replaces: "Ex One" })),
    ["Example sent it, but isn't the owner anymore, so the page is hidden."],
  );
});

it("lets a page be approved only when there is something to judge", () => {
  assert.isTrue(canBeApproved(sent()));
  assert.isTrue(canBeApproved(sent({ status: "replaced" })));
  assert.isFalse(canBeApproved(sent({ status: "replaced", links: {} })));
  assert.isFalse(canBeApproved(sent({ status: "approved" })));
});
