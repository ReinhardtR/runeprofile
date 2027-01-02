import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { AppRoute } from "../routes.ts";
import { GroupActivities } from "./group-activities.ts";

const activitiesOf = (total: number, page = 1) =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(GroupActivities, {
      name: "Example Grp",
      page,
    });
    return scene
      .keepPending("atlas")
      .loaded("activities", { activities: [], total, page, pageSize: 10 });
  });

const button = (name: string) => HtmlLocator.role("button", { name });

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
        .expect(HtmlLocator.role("navigation", { name: "Pages" }))
        .toBeAbsent();
    }),
  );

  it.effect("have none after the last, and lead back to it from there", () =>
    Effect.gen(function* () {
      const scene = yield* activitiesOf(21, 99);
      scene.expect(Locator.text("Nothing on this page")).toExist();
      const isOff = { "aria-disabled": "true" };
      scene.expect(button("Next page")).toHaveAttributes(isOff);
      scene.expect(button("Last page")).toHaveAttributes(isOff);
      scene
        .click(button("Previous page"))
        .emitted({ _tag: "PickedPage", page: 3 });
    }),
  );
});

describe("the address of a group's activities", () => {
  const pageIn = (search: string) =>
    Option.map(AppRoute.parse(`/group/Example${search}`), (route) =>
      route._tag === "Group" ? route.search : route._tag,
    );

  it("has a page", () => {
    expect(pageIn("?activityPage=2")).toEqual(Option.some({ activityPage: 2 }));
  });

  it("leaves out a page that can't be", () => {
    for (const page of ["1.5", "0", "-1", "1001", "two"]) {
      expect(pageIn(`?activityPage=${page}`)).toEqual(Option.some({}));
    }
  });
});
