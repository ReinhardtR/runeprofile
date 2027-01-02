// @vitest-environment happy-dom
import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Schedule, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { Component } from "effect/ui";
import { BrowserHost, BrowserRouter, Html } from "effect/ui/html";

import type { Customization } from "@runeprofile/contract/site/customize";
import { LoginLinkExpired } from "@runeprofile/contract/site/errors";

import { ApiUrl } from "../api/api-url.ts";
import { Retries } from "../api/retry-reads.ts";
import { TabStore } from "../browser/storage.ts";
import { AppRoute } from "../routes.ts";
import { CustomizeClient } from "./api.ts";
import { CustomizeSession, sessionLayer } from "./session.ts";

const profile = (username: string): Customization => ({
  username,
  badge: null,
  cosmetics: {},
  patreon: null,
});
const [NEW_LINK, USED_LINK] = ["a".repeat(64), "b".repeat(64)];
const { message } = new LoginLinkExpired();

/** Someone is logged in as Example. The new link is for their other profile. */
const Api = Layer.mergeAll(
  Layer.succeed(ApiUrl, "http://api.test"),
  Layer.succeed(Retries, 0),
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make(
      Effect.fnUntraced(function* (request) {
        const { method, body } = yield* Effect.orDie(
          HttpClientRequest.toWeb(request),
        );
        const sent = yield* Effect.promise(() => new Response(body).text());
        const response =
          method === "GET"
            ? Response.json(profile("Example"))
            : sent.includes(NEW_LINK)
              ? Response.json(profile("Ex Other"))
              : Response.json(
                  { code: "LoginLinkExpired", message },
                  { status: 401 },
                );
        return HttpClientResponse.fromWeb(request, response);
      }),
    ),
  ),
);

const Page = Html.component({
  name: "Page",
  model: Schema.Null,
  message: Schema.Never,
  reads: { session: CustomizeSession },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { session } = h.reads.session;
      const name = session && (session.customization?.username ?? "nobody");
      return h.p.children(`${name}: ${session?.problem ?? "fine"}`);
    },
  })
  .pipe(
    Component.provide([CustomizeSession, sessionLayer]),
    Component.provide([CustomizeClient.layer, TabStore.layer]),
  );

const Site = BrowserRouter.layer({ routes: AppRoute }).pipe(
  Layer.provideMerge(Api),
);

const openAt = Effect.fnUntraced(function* (hash: string) {
  window.location.hash = hash;
  const container = document.createElement("div");
  yield* BrowserHost.mountEffect(Page, {}, container);
  return (text: string) =>
    Effect.sync(() => container.textContent).pipe(
      Effect.repeat({
        until: (shown) => shown === text,
        schedule: Schedule.spaced("10 millis"),
      }),
      Effect.timeoutOrElse({
        duration: "2 seconds",
        orElse: () => Effect.sync(() => container.textContent),
      }),
      Effect.map((shown) => {
        assert.strictEqual(shown, text);
        assert.strictEqual(window.location.hash, "");
      }),
    );
});

layer(Site, { excludeTestServices: true })("a login link", (it) => {
  it.effect("that was used before leaves someone logged in", () =>
    Effect.gen(function* () {
      const shows = yield* openAt(USED_LINK);
      yield* shows(`Example: ${message}`);
    }),
  );

  it.effect("works in a tab that is already open", () =>
    Effect.gen(function* () {
      const shows = yield* openAt("");
      yield* shows("Example: fine");
      window.location.hash = NEW_LINK;
      yield* shows("Ex Other: fine");
    }),
  );
});
