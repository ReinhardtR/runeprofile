import { assert, describe, it } from "@effect/vitest";

import { AppRoute } from "../routes.ts";
import { withSmallLetters } from "./small-letters.ts";

const REDIRECTS = {
  "/Info/Guide": "/info/guide",
  "/Customize": "/customize",
  "/Clan/The%20Pax": "/clan/The%20Pax",
  "/CLAN/the+pax/": "/clan/the+pax",
  "/Group/Ex%c2%a0Grp": "/group/Ex%c2%a0Grp",
  "/Example/Progress": "/Example/progress",
  "/OG/Example.png": "/og/Example.png",
  // As everywhere else, a clan goes before a player.
  "/Clan/Progress": "/clan/Progress",
  "/Info/Progress": "/Info/progress",
  "/Og/PROGRESS": "/Og/progress",
};

const STAYS = [
  "/",
  "/info/guide",
  "/clan/The%20Pax",
  "/group/Example",
  "/og/Example.png",
  "/Example",
  "/Example/progress",
  "/a/B/c",
  "/OG/Example",
  "/OG/Examplepng",
  "/Clan/%E0%A4%A/x",
  "//Example.com/Progress",
];

describe("capitals in an address", () => {
  for (const [from, to] of Object.entries(REDIRECTS)) {
    it(`${from} is ${to}`, () => {
      assert.strictEqual(withSmallLetters(from), to);
      assert.isUndefined(withSmallLetters(to), "it redirects again");
    });
  }

  for (const path of STAYS) {
    it(`${path} stays`, () => {
      assert.isUndefined(withSmallLetters(path));
    });
  }

  for (const username of ["Clan", "Group", "Info", "Legal", "Og", "OG"]) {
    it(`a player can be called ${username}`, () => {
      const params = { username };
      assert.isUndefined(withSmallLetters(AppRoute.Profile.href({ params })));
      assert.isUndefined(withSmallLetters(AppRoute.Progress.href({ params })));
    });
  }
});
