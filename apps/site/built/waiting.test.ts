import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { freshSite } from "./site.ts";

it.live("a group doesn't wait for the official hiscores", () =>
  Effect.gen(function* () {
    const site = yield* freshSite();
    yield* site.get("/group/Example");
    assert.sameMembers(site.asked, [
      "/groups/Example",
      "/groups/Example/activities",
    ]);
  }),
);
