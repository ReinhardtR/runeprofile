import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Path, Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { PublicApi } from "./public-api.ts";
import { factsOf } from "./testing/facts-of.ts";

const ROUTE = String.raw`^/paths//[^ ]+/get`;

/** What may differ from the docs before Effect. */
const ON_PURPOSE = [
  // An API key that isn't valid has always been answered with a 401.
  new RegExp(`${ROUTE}/responses/401/`),
  // Effect says what an answer is on its shape, and the docs show it on both.
  /^\/components\/schemas\/\w+\/description = /,
  // The clan of a player can be null. Now that's said where it's used.
  /^\/components\/schemas\/ClanInfo can be null$/,
  // They were `ClanHighlightItem` and a value. Now they have the same fields
  // themselves.
  /^\/components\/schemas\/ClanHighlight\/oneOf\/3\/properties\/drops\/items\//,
  // Without this one there is no such path, but the docs called it optional.
  new RegExp(`${ROUTE}/parameters/0/required = (true|false)$`),
  new RegExp(
    `^/paths//drop-rates/{itemId}/get/parameters/0/schema can be null`,
  ),
  // A new link that a clan can have.
  /^\/components\/schemas\/ClanResponse\/properties\/page\/properties\/links\/properties( are discord, website, youtube, twitch(, x)?$|\/x\/)/,
  // Effect's own note on a file. No tool knows it.
  new RegExp(`${ROUTE}/responses/200/content/[^ ]+/x-effect-stream/`),
];

describe("PublicApi", () => {
  it.effect("has the docs from before Effect", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const released = yield* fs
        .readFileString(path.join(import.meta.dirname, "testing/released.json"))
        .pipe(
          Effect.flatMap(
            Schema.decodeEffect(Schema.fromJsonString(Schema.Unknown)),
          ),
          Effect.map(factsOf),
        );
      const now = factsOf(OpenApi.fromApi(PublicApi));
      const different = [
        ...[...released].filter((fact) => !now.has(fact)),
        ...[...now].filter((fact) => !released.has(fact)),
      ];
      assert.deepStrictEqual(
        different.filter((fact) => !ON_PURPOSE.some((one) => one.test(fact))),
        [],
      );
      for (const one of ON_PURPOSE) {
        assert.isTrue(
          different.some((fact) => one.test(fact)),
          `${one} is the same again`,
        );
      }
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it("says that a key is optional, everywhere", () => {
    const { paths, security } = OpenApi.fromApi(PublicApi);
    assert.deepStrictEqual(security, [{}, { apiKey: [] }]);
    // That goes for each route that doesn't say something else.
    const routes = Object.values(paths).flatMap((path) => Object.values(path));
    assert.isNotEmpty(routes);
    for (const route of routes) assert.notProperty(route, "security");
  });
});
