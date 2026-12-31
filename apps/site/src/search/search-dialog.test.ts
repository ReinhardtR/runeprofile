// @vitest-environment happy-dom
import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Schedule, Schema } from "effect";
import { Component, Router } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";

import { FakeAnswers } from "../api/fake-answers.ts";
import { SiteClient } from "../api/site-client.ts";
import { Header } from "../layout/header.ts";
import { AppRoute } from "../routes.ts";
import { ApiFake } from "../testing/api-fake.ts";
import { exampleProfile } from "../testing/example-profile.ts";
import { PlayerSearch } from "./player-search.ts";
import { SearchLauncher } from "./search-launcher.ts";

const { username, accountType, perks } = exampleProfile;

const Site = Layer.mergeAll(
  Router.memory({ routes: AppRoute, url: "/Example" }),
  FakeAnswers((url) =>
    url.pathname === "/profiles"
      ? Effect.sync(() => Response.json([{ username, accountType, perks }]))
      : undefined,
  ).pipe(Layer.provideMerge(ApiFake([]))),
);

const Page = Html.component({
  name: "Page",
  model: Schema.Null,
  message: Schema.Never,
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.div.children(Header(h, {}), SearchLauncher(h, {})),
  })
  .pipe(Component.provide([PlayerSearch, SiteClient.layer]));

/** Polls, as only a real page moves the focus and that takes a few frames. */
const eventually = <A>(read: () => A | null | undefined) =>
  Effect.suspend(() => Effect.fromNullishOr(read())).pipe(
    Effect.retry(Schedule.spaced("10 millis")),
    Effect.timeout("3 seconds"),
  );

const find = <E extends HTMLElement>(selector: string) =>
  document.querySelector<E>(selector);
const dialog = () => find("[role=dialog]");
const isGone = () => dialog() === null || null;

const press = (key: string) =>
  Effect.sync(() =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    ),
  );

/** Gives the button that opened it. */
const openSearch = Effect.gen(function* () {
  const container = document.createElement("div");
  yield* Effect.acquireRelease(
    Effect.sync(() => document.body.append(container)),
    () => Effect.sync(() => container.remove()),
  );
  yield* BrowserHost.mountEffect(Page, {}, container);
  const opener = yield* eventually(() => find("header button"));
  opener.focus();
  opener.click();
  yield* eventually(() => document.activeElement?.closest("[role=dialog]"));
  return opener;
});

layer(Site, { excludeTestServices: true })("the search", (it) => {
  it.effect("gives the focus back to the button that opened it", () =>
    Effect.gen(function* () {
      const opener = yield* openSearch;
      yield* press("Escape");
      yield* eventually(isGone);
      assert.strictEqual(document.activeElement, opener);
    }),
  );

  it.effect("doesn't open again when Enter is pressed twice", () =>
    Effect.gen(function* () {
      const opener = yield* openSearch;
      const input = yield* eventually(() => find<HTMLInputElement>("input"));
      input.value = username;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      yield* eventually(() => find("[role=option][data-highlighted]"));
      yield* press("Enter");
      yield* eventually(isGone);
      assert.notStrictEqual(document.activeElement, opener);
    }),
  );
});
