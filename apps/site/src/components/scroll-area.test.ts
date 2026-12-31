import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { DiscordBotPage } from "../info/discord-bot-page.ts";
import { StatsPanel } from "../profile/stats/stats-panel.ts";
import { PlayerSearch } from "../search/player-search.ts";
import { settings } from "../settings/flags.ts";
import { exampleProfile } from "../testing/example-profile.ts";

const BotPage = DiscordBotPage.pipe(Component.provide([PlayerSearch]));

const Site = settings.pipe(
  Layer.provideMerge(KeyValueStore.layerMemory),
  Layer.provideMerge(TestHost.layer()),
);

const area = (name: string) => HtmlLocator.role("group", { name });

layer(Site)("text that scrolls stops the keyboard:", (it) => {
  for (const [tab, name] of [
    ["quests", "Quests"],
    ["diaries", "Achievement diaries"],
  ] as const) {
    it.effect(name, () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(StatsPanel, {
          profile: exampleProfile,
          tab,
          caTier: 1,
        });
        yield* play.expect(area(name)).toHaveAttribute("tabindex", "0");
      }),
    );
  }

  it.effect("a table", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(BotPage, {});
      yield* play.expect(area("Thresholds")).toHaveAttribute("tabindex", "0");
    }),
  );
});
