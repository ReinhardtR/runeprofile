import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { GroupActivities } from "./group-activities.ts";

const activitiesOf = (total: number) =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(GroupActivities, {
      name: "Example Grp",
      page: 1,
    });
    return scene
      .keepPending("atlas")
      .loaded("activities", { activities: [], total, page: 1, pageSize: 10 });
  });

describe("the pages of a group's activities", () => {
  it.effect("end with the last activity", () =>
    Effect.gen(function* () {
      const even = yield* activitiesOf(20);
      even.expect(Locator.text("Page 1 of 2")).toExist();
      const odd = yield* activitiesOf(21);
      odd.expect(Locator.text("Page 1 of 3")).toExist();
    }),
  );

  it.effect("aren't there when everything fits on one", () =>
    Effect.gen(function* () {
      const scene = yield* activitiesOf(10);
      scene
        .expect(HtmlLocator.role("navigation", { name: "pagination" }))
        .toBeAbsent();
    }),
  );
});
