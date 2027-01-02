import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { shortTimeline } from "@runeprofile/ui/testing/timeline";

import { ActivityFeedCases } from "../profile/activities/activity-feed.cases.ts";

layer(TestHost.layer())("the timeline of a Play", (it) => {
  it.effect("says what someone did, and which answers came", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ActivityFeedCases.broken);
      yield* play.click(HtmlLocator.role("button", { name: "Filter" }));
      const timeline = shortTimeline(play.root.log());
      assert.include(
        timeline,
        "/ActivityFeed QueryChanged activities: Failure",
      );
      assert.match(
        timeline,
        /Update RequestedOpen \(emit from …\/TypeFilter\[\]/,
      );
      assert.isBelow(timeline.split("\n").length, 20, timeline);
    }),
  );
});
