import { layer } from "@effect/vitest";
import { Effect, Layer, Struct } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import {
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_VARPS,
} from "@runeprofile/runescape";

import { App } from "../../app.ts";
import { AppRoute } from "../../routes.ts";
import { exampleProfile } from "../../testing/example-profile.ts";
import { exampleSite } from "../../testing/example-site.ts";
import { fakeApi } from "../../testing/fake-api.ts";

/** Whose only finished boss is Zulrah. */
const varps = Object.fromEntries(
  COMBAT_ACHIEVEMENT_VARPS.map((id, position) => [
    id,
    COMBAT_ACHIEVEMENT_TASKS.filter(
      ({ monster, index }) =>
        monster === "Zulrah" && Math.floor(index / 32) === position,
    ).reduce((value, { index }) => value | (1 << (index % 32)), 0),
  ]),
);

const pageAt = (url: string) =>
  Layer.mergeAll(
    Router.memory({ routes: AppRoute, url }),
    fakeApi({
      ...exampleSite,
      "/profiles/Example": Struct.assign(exampleProfile, {
        combatAchievementVarps: varps,
      }),
    }),
    KeyValueStore.layerMemory,
  ).pipe(Layer.provideMerge(TestHost.layer()));

const completed = HtmlLocator.role("combobox", { name: "Completed" });
const incomplete = HtmlLocator.role("option", { name: "Incomplete" });
const firstTask = HtmlLocator.role("button", { name: /^Noxious Foe/ });

layer(pageAt("/Example?ca-panel=cas"), { buildPerTest: true })(
  "the combat tasks",
  (it) => {
    it.effect("are a new list with other filters, from the top", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
        yield* play.click(firstTask);
        yield* play.expect(firstTask).toHaveAttribute("aria-expanded", "true");

        yield* play.click(completed);
        yield* play.click(incomplete);
        yield* play.expect(firstTask).toHaveAttribute("aria-expanded", "false");
      }),
    );

    it.effect("show no filter as picked after clearing them", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
        yield* play.click(completed);
        yield* play.click(incomplete);
        yield* play.expect(completed).toHaveText("Incomplete");

        yield* play.click(
          HtmlLocator.role("button", { name: "Clear filters" }),
        );
        yield* play.expect(completed).toHaveText("All");
      }),
    );
  },
);

const hideCompleted = HtmlLocator.role("checkbox", { name: "Hide completed" });
const zulrah = HtmlLocator.role("button", { name: "Zulrah" });
const vorkath = HtmlLocator.role("button", { name: "Vorkath" });

layer(pageAt("/Example?ca-panel=cas&ca-view=bosses"), { buildPerTest: true })(
  "the bosses",
  (it) => {
    it.effect("can be only the ones with tasks left", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(App, Router.props(AppRoute));
        yield* play.expect(zulrah).toHaveCount(1);
        yield* play.click(hideCompleted);
        yield* play
          .expect(hideCompleted)
          .toHaveAttribute("aria-checked", "true");
        yield* play.expect(zulrah).toHaveCount(0);
        yield* play.expect(vorkath).toHaveCount(1);
        yield* play.click(hideCompleted);
        yield* play.expect(zulrah).toHaveCount(1);
      }),
    );
  },
);
