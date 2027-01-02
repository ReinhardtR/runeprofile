import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  DEFAULT_CHANNEL_SETTINGS,
  parseDiscordChannelSettings,
} from "@runeprofile/runescape";

import { parseSettings } from "./channel-settings.ts";

const broken = Schema.Union([
  Schema.Null,
  Schema.Boolean,
  Schema.Finite,
  Schema.String,
  Schema.Array(Schema.Union([Schema.Finite, Schema.String])),
  Schema.Record(Schema.String, Schema.Finite),
]);
const orBroken = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(Schema.Union([schema, schema, schema, broken]));

const Type = Schema.Literals([
  "level_up",
  "combat_achievement_task_completed",
  "of_a_newer_version",
  "toString",
  "1",
]);
const Filters = Schema.Struct({
  mode: orBroken(Schema.Literals(["blocklist", "allowlist", "greylist"])),
  types: orBroken(Schema.Array(Schema.Union([Type, Schema.String]))),
  thresholds: orBroken(
    Schema.Record(Schema.String, Schema.Union([Schema.Finite, Schema.Null])),
  ),
  extra: orBroken(Schema.String),
});
const Stored = Schema.Union([
  Schema.Struct({
    version: orBroken(Schema.Literals([1, 2, 3])),
    filters: orBroken(Filters),
    format: orBroken(Schema.Literals(["cards", "embeds", "texts"])),
    extra: orBroken(Schema.String),
  }),
  // Nothing broken, which the one above rarely has.
  Schema.Struct({
    version: Schema.Literals([1, 2]),
    filters: Schema.Struct({
      mode: Schema.Literals(["blocklist", "allowlist"]),
      types: Schema.Array(Schema.Union([Type, Schema.String])),
      thresholds: Schema.Record(
        Schema.Union([Type, Schema.String]),
        Schema.Finite,
      ),
    }),
    format: Schema.optionalKey(Schema.Literals(["cards", "embeds"])),
  }),
  broken,
]);

/**
 * The way it comes out of the database. Without "__proto__", that zod left out:
 * no command can save it.
 */
const fromJson = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value), (key, value) =>
    key === "__proto__" ? undefined : value,
  );

it.effect.prop(
  "settings are read like the released API read them",
  { stored: Stored },
  ({ stored }) =>
    Effect.gen(function* () {
      const saved = fromJson(stored);
      assert.deepStrictEqual(
        yield* parseSettings(saved),
        parseDiscordChannelSettings(saved) ?? DEFAULT_CHANNEL_SETTINGS,
      );
    }),
  { arbitrary: { runs: 3000 } },
);

it.effect("also the odd ones", () =>
  Effect.gen(function* () {
    const filters = { mode: "blocklist", types: [], thresholds: {} };
    for (const text of [
      `{"version":2}`,
      `{"version":2,"filters":null}`,
      `{"version":2,"format":null}`,
      `{"version":1}`,
      `{"version":"2"}`,
      `{"version":1,"format":"embeds","filters":${JSON.stringify(filters)}}`,
      ...[1, 2].map(
        (version) =>
          `{"version":${version},"filters":{"mode":"allowlist","types":["a","a"],"thresholds":{"a":1.5,"":-0.5}}}`,
      ),
      `{"version":2,"filters":{"mode":"allowlist","types":[],"thresholds":[]}}`,
      `{"version":2,"filters":{"mode":"allowlist","types":[],"thresholds":[1]}}`,
      `[]`,
      `[{"version":2}]`,
    ]) {
      const saved: unknown = JSON.parse(text);
      assert.deepStrictEqual(
        yield* parseSettings(saved),
        parseDiscordChannelSettings(saved) ?? DEFAULT_CHANNEL_SETTINGS,
        text,
      );
    }
  }),
);
