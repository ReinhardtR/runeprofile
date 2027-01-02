import { assert, layer } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";

import { type SiteAlerts, openAlerts } from "./alerts.ts";

const alert = { variant: "info", title: "Title", text: "Text" } as const;
const alerts: SiteAlerts = [
  { ...alert, id: "seen", firstDay: "2026-01-01", lastDay: "2026-01-31" },
  { ...alert, id: "new", firstDay: "2026-01-10", lastDay: "2026-01-10" },
  { ...alert, id: "later", firstDay: "2026-02-01", lastDay: "2026-02-28" },
];

const openOn = (day: string) =>
  TestClock.setTime(
    DateTime.toEpochMillis(DateTime.makeUnsafe(`${day}T23:00:00Z`)),
  ).pipe(
    Effect.andThen(openAlerts(alerts)),
    Effect.map((open) => open.map(({ id }) => id)),
  );

layer(KeyValueStore.layerMemory, { buildPerTest: true })("openAlerts", (it) => {
  it.effect("shows the alerts of today that weren't dismissed", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      yield* store.set("dismissed-alerts", `["seen"]`);
      assert.deepStrictEqual(yield* openOn("2026-01-10"), ["new"]);
    }),
  );

  it.effect("forgets dismissed alerts that are over", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      yield* store.set("dismissed-alerts", `["seen","long-gone"]`);
      yield* openOn("2026-01-10");
      assert.strictEqual(yield* store.get("dismissed-alerts"), `["seen"]`);
    }),
  );

  it.effect("shows them when what was saved can't be read", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      yield* store.set("dismissed-alerts", "nonsense");
      assert.deepStrictEqual(yield* openOn("2026-01-10"), ["seen", "new"]);
    }),
  );
});

const readOnly = Layer.effect(
  KeyValueStore.KeyValueStore,
  Effect.gen(function* () {
    const store = yield* KeyValueStore.KeyValueStore;
    yield* store.set("dismissed-alerts", `["long-gone"]`);
    return {
      ...store,
      set: (key: string) =>
        Effect.fail(
          new KeyValueStore.KeyValueStoreError({
            key,
            method: "set",
            message: "No room left",
          }),
        ),
    };
  }),
).pipe(Layer.provide(KeyValueStore.layerMemory));

layer(readOnly)("openAlerts without room left", (it) => {
  it.effect("shows them too", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* openOn("2026-01-10"), ["seen", "new"]);
    }),
  );
});
