import { assert, layer } from "@effect/vitest";
import { Cause, Effect, Exit, Layer, Schema } from "effect";
import { Component, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlPlay, HtmlScene } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { ActivityFeed } from "../profile/activities/activity-feed.ts";
import { ListActivities } from "../profile/queries.ts";
import { queriesOn } from "./fake-api.ts";

const Message = UiSchema.TaggedEnum({ Toggled: {} });
type Message = typeof Message.Type;
type Content = (h: Html.H<Message>) => View.Input<Message, never>;

/** Shows `content` once it's open. */
const Panel = (content: Content) =>
  Html.component({
    name: "Panel",
    model: Schema.Struct({ isOpen: Schema.Boolean }),
    message: Message,
  }).make({
    init: () => ({ isOpen: false }),
    update: { Toggled: ($) => ({ isOpen: !$.model.isOpen }) },
    view: (h, { isOpen }) =>
      h.div.children(
        h.button.on("click", Message.Toggled()).children("Open"),
        isOpen && content(h),
      ),
  });

const Item = Html.component({
  name: "Item",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.p.children("Item"),
});

const CASES: Record<string, readonly [Content, string]> = {
  "a button without a name": [
    (h) => h.div.children(h.button.class("icon")),
    'a button has no name. Give it text or an aria-label: <button class="icon">',
  ],
  "two buttons with one name": [
    (h) => h.div.children(h.button.children("Open")),
    'a small screen shows more than one button "Open"',
  ],
  "one key twice": [
    (h) => h.div.children(h.p.key("a"), h.p.key("a")),
    "two siblings share the key p[a]",
  ],
  "one component twice": [
    (h) => h.div.children(Item(h, {}), Item(h, {})),
    "give each Item its own `key`",
  ],
};

layer(TestHost.layer(), { buildPerTest: true })("every step", (it) => {
  for (const [name, [content, problem]] of Object.entries(CASES)) {
    it.effect(`finds ${name}`, () =>
      Effect.gen(function* () {
        const exit = yield* HtmlPlay.make(Panel(content), {}).pipe(
          Effect.flatMap((play) => play.click("Open")),
          Effect.scoped,
          Effect.exit,
        );
        assert.isTrue(Exit.isFailure(exit));
        if (Exit.isFailure(exit)) {
          assert.include(Cause.pretty(exit.cause), problem);
        }
      }),
    );
  }

  it.effect("lets a phone and a big screen each have their own button", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(
        Panel((h) =>
          h.div.children(
            h.button.class("lg:hidden").children("Menu"),
            h.button.class("hidden lg:flex").children("Menu"),
          ),
        ),
        {},
      );
      yield* play.click("Open");
    }),
  );

  it.effect("finds a made-up answer the API would never give", () =>
    Effect.gen(function* () {
      const Feed = ActivityFeed.pipe(
        Component.provide(
          queriesOn(Layer.mergeAll(ListActivities.layer, GetItemAtlas.layer), {
            "/profiles/Example/activities": { activities: [] },
          }),
        ),
      );
      const exit = yield* HtmlPlay.make(Feed, { username: "Example" }).pipe(
        Effect.scoped,
        Effect.exit,
      );
      assert.include(
        Exit.isFailure(exit) && Cause.pretty(exit.cause),
        "the answer to `activities` isn't what the contract says",
      );
    }),
  );

  it.effect("looks at scenes too", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(
        Panel((h) => h.div.children(h.button)),
        {},
      );
      assert.throws(() => scene.click("Open"), /a button has no name/);
    }),
  );
});
