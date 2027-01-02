import { assert, describe, it } from "@effect/vitest";
import { Query } from "effect/ui";

import { GetClanCustomization } from "./api.ts";
import { SaveClanPage } from "./save-clan-page.ts";

describe("saving a clan's page", () => {
  it("says that it changes what the page is made from", () => {
    const username = "Example";
    const save = SaveClanPage.make({ username, links: {}, isMoving: false });
    assert.isTrue(
      Query.invalidatesEntry(save, GetClanCustomization, { username }),
    );
    assert.isFalse(
      Query.invalidatesEntry(save, GetClanCustomization, {
        username: "Ex Other",
      }),
    );
  });
});
