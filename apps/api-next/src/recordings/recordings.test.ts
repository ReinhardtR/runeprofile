import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { readdirSync } from "node:fs";
import path from "node:path";
import { expect } from "vitest";

import { Recorder, type Step, get } from "./testing/Recorder.ts";
import { BANNER, LOGO } from "./testing/seed.ts";
import { hitRateLimit } from "./testing/world.ts";

/**
 * What every route answers, in `recorded/`. A change you meant to make is
 * recorded with `pnpm test:record`, and the diff shows what it does.
 */
const RECORDED = path.join(import.meta.dirname, "recorded");

const SITE = { origin: "https://runeprofile.com" };
const OTHER_SITE = { origin: "https://example.com" };
const CLAN = "/v1/clans/the%20pax";

const preflight = (path: string, headers: Record<string, string>) => ({
  method: "OPTIONS",
  path,
  headers: { ...headers, "access-control-request-method": "GET" },
});

const v1 = (path: string) => [get(`/v1${path}`)];

const recordings: Readonly<Record<string, ReadonlyArray<Step>>> = {
  "clans/clan": [
    get("/clans/the%20pax?limit=1"),
    ({ nextCursor }) =>
      get(`/clans/the%20pax?limit=1&cursor=${String(nextCursor)}`),
  ],
  "clans/clan unknown": [get("/clans/nobody")],
  "clans/clan bad cursor": [get("/clans/the%20pax?cursor=u-%25E0")],
  "clans/members": [get("/clans/the%20pax/members")],
  "clans/moments": [
    get("/clans/the%20pax/moments"),
    get("/clans/the%20pax/moments?again"),
  ],
  "clans/activities": [get("/clans/the%20pax/activities?limit=2")],
  "clans/image": [get(`/clan-images/${LOGO}`, OTHER_SITE)],
  "clans/image jpg": [get(`/clan-images/${BANNER}`)],
  "clans/image unknown": [get(`/clan-images/${LOGO.replace("1", "2")}`)],
  "clans/image invalid name": [get("/clan-images/alice")],

  "v1/clan": v1("/clans/the%20pax"),
  "v1/clan unknown": v1("/clans/nobody"),
  "v1/clan highlights": v1("/clans/the%20pax/highlights"),
  "v1/clan activities": v1("/clans/the%20pax/activities"),
  "v1/docs": v1("/docs"),
  "v1/unknown path": v1("/nope"),

  "platform/api key": [get(CLAN, { "x-api-key": "standard-key" })],
  "platform/api key of a partner": [get(CLAN, { "x-api-key": "partner-key" })],
  "platform/api key inactive": [get(CLAN, { "x-api-key": "old-key" })],
  "platform/rate limited": [hitRateLimit, get(CLAN)],
  "platform/from the edge cache": [get(CLAN), get(CLAN)],
  "platform/invalid request": v1("/clans/the%20pax?limit=1000&direction=up"),
  "platform/preflight of the public api": [preflight(CLAN, OTHER_SITE)],
  "platform/preflight of our site": [preflight("/clans/the%20pax", SITE)],
  "platform/preflight of another site": [
    preflight("/clans/the%20pax", OTHER_SITE),
  ],
  "platform/from our site": [get("/clans/nobody", SITE)],
  "platform/from another site": [get("/clans/nobody", OTHER_SITE)],
  "platform/unknown path": [get("/nope", SITE)],
  "platform/other method": [{ method: "POST", path: "/clans/nobody" }],
  "platform/head": [{ method: "HEAD", path: "/clans/nobody" }],
};

const fileOf = (name: string) => `${name.replaceAll(" ", "-")}.txt`;

layer(Recorder.layer, { excludeTestServices: true })("recordings", (it) => {
  for (const [name, steps] of Object.entries(recordings)) {
    it.effect(name, () =>
      Effect.gen(function* () {
        const recorder = yield* Recorder;
        const played = yield* recorder.play(steps);
        yield* Effect.promise(() =>
          expect(played).toMatchFileSnapshot(path.join(RECORDED, fileOf(name))),
        );
      }),
    );
  }

  it.effect("no answer contains an account id", () =>
    Effect.gen(function* () {
      const { leaks } = yield* Recorder;
      expect(leaks).toEqual([]);
    }),
  );

  it("no recording is left over from a request that is gone", () => {
    const recorded = readdirSync(RECORDED, {
      recursive: true,
      encoding: "utf8",
    }).filter((name) => name.endsWith(".txt"));
    expect(recorded.toSorted()).toEqual(
      Object.keys(recordings).map(fileOf).toSorted(),
    );
  });
});
