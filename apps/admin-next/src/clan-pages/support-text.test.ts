import { assert, it } from "@effect/vitest";

import { accountTypeOf } from "@runeprofile/domain/account";

import { Timestamp } from "../api/timestamp.ts";
import type { SentPage } from "./clan-pages-api.ts";
import { canBeApproved, noticesOf, supportText } from "./support-text.ts";

const example = {
  username: "Example",
  bannedName: null,
  accountType: accountTypeOf(0),
};

const sent = (more: Partial<SentPage> = {}): SentPage => ({
  id: 1,
  clanId: 1,
  clanName: "The Pax",
  isClanBlocked: false,
  status: "pending",
  isChange: false,
  logo: null,
  banner: null,
  links: { discord: "https://discord.gg/example" },
  updatedAt: Timestamp.make("2026-01-01 12:00:00"),
  memberCount: 5,
  owner: example,
  staffCount: 0,
  sponsor: null,
  ...more,
});

it("says who pays for a page, or why it is hidden", () => {
  const paidBy = (more: Partial<NonNullable<SentPage["sponsor"]>>) =>
    supportText(
      sent({
        sponsor: {
          ...example,
          isInClan: true,
          hasFreeClanPerks: false,
          patreonTier: "clan",
          isPatreonForThis: true,
          ...more,
        },
      }),
    );
  assert.strictEqual(paidBy({}), "Clan supporter on Patreon.");
  assert.strictEqual(
    paidBy({ patreonTier: null, hasFreeClanPerks: true }),
    "Free clan perks.",
  );
  for (const why of [
    supportText(sent()),
    paidBy({ bannedName: "Ex Banned", hasFreeClanPerks: true }),
    paidBy({ isInClan: false, hasFreeClanPerks: true }),
    paidBy({ patreonTier: "supporter" }),
    paidBy({ isPatreonForThis: false }),
  ]) {
    assert.match(why, /hidden\.$/);
  }
});

it("says what is wrong with the clan", () => {
  assert.deepStrictEqual(noticesOf(sent()), []);
  assert.lengthOf(noticesOf(sent({ isClanBlocked: true, owner: null })), 2);
});

it("lets a page be approved only when there is something to judge", () => {
  assert.isTrue(canBeApproved(sent()));
  assert.isFalse(canBeApproved(sent({ links: {} })));
  assert.isTrue(canBeApproved(sent({ links: {}, isChange: true })));
  assert.isFalse(canBeApproved(sent({ status: "approved" })));
  assert.isFalse(canBeApproved(sent({ status: "blocked" })));
});
