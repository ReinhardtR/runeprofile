import { describe, it, layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing";
import { Story, TestHost } from "effect/ui/testing";

import { TypeFilterCases } from "./type-filter.cases.ts";
import {
  TypeFilter,
  TypeFilterEvents,
  TypeFilterMessage,
} from "./type-filter.ts";

const item = (name: string) => HtmlLocator.role("menuitemcheckbox", { name });

describe("picking kinds of activity", () => {
  it.effect("adds one, and takes away one that was picked", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(TypeFilter, { selected: ["level_up"] });
      story
        .send(TypeFilterMessage.Picked({ type: "pet_obtained" }))
        .emitted(
          TypeFilterEvents.PickedTypes({ types: ["level_up", "pet_obtained"] }),
        )
        .send(TypeFilterMessage.Picked({ type: "level_up" }))
        .emitted(TypeFilterEvents.PickedTypes({ types: [] }));
    }),
  );

  it.effect("counts them on the button", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(TypeFilter, {
        selected: ["level_up", "pet_obtained"],
      });
      scene.expect(HtmlLocator.role("button", { name: "2 filters" })).toExist();
    }),
  );
});

layer(TestHost.layer())("the open menu", (it) => {
  it.effect("checks what is picked", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(TypeFilterCases.two);
      yield* play.expect(item("Pet")).toHaveAttribute("aria-checked", "true");
      yield* play
        .expect(item("Maxed"))
        .toHaveAttribute("aria-checked", "false");
    }),
  );
});
