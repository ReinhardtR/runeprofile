import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { ActivityStrip } from "../profile/activities/activity-strip.ts";
import type { Activity } from "./activity.ts";
import type { Phrase } from "./phrases.ts";
import { sentenceAfterName, storyOf } from "./stories.ts";

const moment = { id: "1", createdAt: "2026-12-30T12:00:00Z" } as const;
const maxed: Activity = { ...moment, type: "maxed", data: {} };
const firstKill: Activity = {
  ...moment,
  type: "kc_milestone",
  data: { boss: "Zulrah", kc: 1 },
};
const diary: Activity = {
  ...moment,
  type: "achievement_diary_tier_completed",
  data: { areaId: 2, tier: 3 },
};
const pet: Activity = {
  ...moment,
  type: "pet_obtained",
  data: { itemId: 13262, count: 2 },
};

const read = (sentence: ReadonlyArray<Phrase> | undefined) =>
  sentence
    ?.map((phrase) => (typeof phrase === "string" ? phrase : phrase.thing))
    .join(" ");

describe("what a player did", () => {
  it.each([
    [maxed, "Maxed all skills.", "has Maxed all skills."],
    [firstKill, "Got first KC at Zulrah", "got their first KC at Zulrah"],
    [
      diary,
      "Completed the Falador Elite Diary",
      "completed the Falador Elite Diary",
    ],
  ])("reads well alone and after a name: $type", (activity, alone, after) => {
    assert.strictEqual(read(storyOf(activity)?.sentence), alone);
    assert.strictEqual(read(sentenceAfterName(activity)), after);
  });

  it.effect("is one link to the wiki in a strip, with all of its words", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(ActivityStrip, {
        title: "Recent Activities",
        activities: [pet],
        itemSize: 36,
      });
      const name = "Received a duplicate pet Abyssal orphan (x2) Pet x2";
      scene.keepPending("atlas");
      scene.expect(HtmlLocator.role("link", { name })).toExist();
      scene.expect(HtmlLocator.role("link")).toHaveCount(1);
      scene.expect(Locator.text("Abyssal orphan")).toExist();
    }),
  );
});
