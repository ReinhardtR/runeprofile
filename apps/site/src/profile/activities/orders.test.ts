import { assert, describe, it, layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Story, TestHost } from "effect/ui/testing";

import type { ActivityType } from "@runeprofile/domain/activity";

import { ActivityFeedCases } from "./activity-feed.cases.ts";
import { TypeFilter, TypeFilterMessage } from "./type-filter.ts";

describe("the kinds of activity", () => {
  it.each<ReadonlyArray<ActivityType>>([
    [],
    ["level_up"],
    ["level_up", "maxed"],
  ])("are never picked twice, starting with %j", (...selected) => {
    const { closed } = Story.explore(
      TypeFilter,
      { selected },
      {
        messages: [
          TypeFilterMessage.RequestedOpen({ isOpen: true }),
          TypeFilterMessage.RequestedOpen({ isOpen: false }),
          TypeFilterMessage.Picked({ type: "level_up" }),
          TypeFilterMessage.Picked({ type: "maxed" }),
          TypeFilterMessage.Cleared(),
        ],
        invariant: ({ emitted }) => {
          for (const { types } of emitted) {
            assert.strictEqual(new Set(types).size, types.length);
          }
        },
        depth: 4,
      },
    );
    assert.isTrue(closed);
  });
});

const kind = (name: string) => HtmlLocator.role("menuitemcheckbox", { name });

layer(TestHost.layer())("two kinds, one right after the other", (it) => {
  it.effect("are both picked", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(ActivityFeedCases.long);
      yield* play.click(HtmlLocator.role("button", { name: "Filter" }));
      yield* play.click(kind("Level Up"));
      yield* play.click(kind("Maxed"));
      yield* play
        .expect(HtmlLocator.role("button", { name: "2 filters" }))
        .toExist();
    }),
  );
});
