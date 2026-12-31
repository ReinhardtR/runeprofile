import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { GroupActivitiesCases } from "./group-activities.cases.ts";

layer(TestHost.layer())("a group's activities that can't be loaded", (it) => {
  it.effect.fails("say so", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(GroupActivitiesCases.broken);
      yield* play.expect(Locator.text(/Couldn't load/)).toExist();
    }),
  );
});
