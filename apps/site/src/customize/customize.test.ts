import { assert, describe, it } from "@effect/vitest";

import type { ClanCustomization } from "@runeprofile/contract/site/customize";

import { readLinks } from "./clan-links.ts";
import { canSave, explanationOf, saveLabelOf } from "./clan-status.ts";

const approved = {
  username: "Example",
  clan: { name: "The Pax", canEdit: true },
  hasClanPerks: true,
  isCovered: true,
  sharedBy: null,
  elsewhere: null,
  management: {
    role: "owner" as const,
    isBlocked: false,
    canClaim: false,
    renamedFrom: null,
    claim: null,
    isNameInUse: false,
    staff: [],
  },
  patreon: { tier: "clan", otherProfiles: [] },
  status: "approved" as const,
  page: { logo: null, banner: null, links: {} },
  waiting: null,
} satisfies ClanCustomization;

describe("the links of a clan", () => {
  it("become full addresses, without the empty ones", () => {
    const { links } = readLinks({
      discord: " discord.gg/thepax ",
      website: "http://example.com",
      twitch: "",
    });
    assert.deepStrictEqual(links, {
      discord: "https://discord.gg/thepax",
      website: "https://example.com/",
    });
  });

  it("each say what is wrong with them", () => {
    const { links, errorOf } = readLinks({
      discord: "example.com",
      website: "https://example.com",
      youtube: "nothing",
    });
    assert.isUndefined(links);
    assert.strictEqual(
      errorOf("discord"),
      "Not a Discord link, like discord.gg/yourclan.",
    );
    assert.isUndefined(errorOf("website"));
    assert.strictEqual(
      errorOf("youtube"),
      "Not a YouTube link, like youtube.com/@yourclan.",
    );
  });
});

describe("the page of a clan", () => {
  it("can be saved by its owner", () => {
    assert.isTrue(canSave(approved));
    assert.strictEqual(saveLabelOf(approved, false), "Saved");
    assert.strictEqual(saveLabelOf(approved, true), "Save clan page");
  });

  it("is sent in the first time", () => {
    const first = { ...approved, status: null, isCovered: false };
    assert.strictEqual(saveLabelOf(first, false), "Send in for approval");
    assert.match(explanationOf(first) ?? "", /^We check each clan once/);
  });

  it("can't be saved by others, or once it was turned down", () => {
    const others = {
      ...approved,
      clan: { name: "The Pax", canEdit: false },
      management: { ...approved.management, role: null },
    };
    assert.isFalse(canSave(others));
    assert.match(explanationOf(others) ?? "", /^Only the owner of The Pax/);
    assert.isFalse(canSave({ ...approved, status: "blocked" }));
  });

  it("can take over the Patreon from another clan", () => {
    const elsewhere = { ...approved, elsewhere: "Example 2" };
    assert.strictEqual(
      saveLabelOf(elsewhere, false),
      "Use it for this clan instead",
    );
  });

  it("leaves it to the connect button to say what a Patreon is for", () => {
    assert.isUndefined(
      explanationOf({ ...approved, hasClanPerks: false, patreon: null }),
    );
  });
});
