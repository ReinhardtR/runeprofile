import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { readdirSync } from "node:fs";
import path from "node:path";
import { expect, vi } from "vitest";

import { Recorder, type Step, get } from "./testing/recorder.ts";
import { BANNER, ID, LOGO } from "./testing/seed.ts";
import { MODEL_ETAG, hitRateLimit } from "./testing/world.ts";

vi.mock("@runeprofile/runescape/frontpage-event", async (original) => ({
  ...(await original()),
  FRONTPAGE_EVENT: {
    name: "Test Event",
    clogItemIds: [12921, 20997],
    purpleItemIds: [20997],
    launchesAt: null,
  },
}));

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

const askHiscores = (usernames: ReadonlyArray<string>): Step => ({
  method: "POST",
  path: "/hiscores/batch",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ usernames, leaderboard: "normal" }),
});

const again = (previous: { readonly [field: string]: unknown }) =>
  `cursor=${String(previous["nextCursor"])}`;

const v1 = (path: string) => [get(`/v1${path}`)];

const recordings: Readonly<Record<string, ReadonlyArray<Step>>> = {
  "profiles/search": [get("/profiles?q=A")],
  "profiles/search without a term": [get("/profiles")],
  "profiles/search rate limited": [hitRateLimit, get("/profiles?q=a")],
  "profiles/profile": [get("/profiles/alice")],
  "profiles/profile again": [get("/profiles/bob"), get("/profiles/bob")],
  "profiles/profile unknown": [get("/profiles/nobody")],
  "profiles/profile invalid name": [get("/profiles/much-too-long-name")],
  "profiles/profile from our site": [get("/profiles/carol", SITE)],
  "profiles/profile from another site": [get("/profiles/carol", OTHER_SITE)],
  "profiles/preflight": [preflight("/profiles/alice", SITE)],
  "profiles/progress": [get("/profiles/alice/progress")],
  "profiles/progress of nobody": [get("/profiles/nobody/progress")],
  "profiles/clog page": [get("/profiles/alice/collection-log/zulrah")],
  "profiles/clog page unknown": [get("/profiles/alice/collection-log/x")],
  "profiles/clog page of nobody": [
    get("/profiles/nobody/collection-log/zulrah"),
  ],
  "profiles/activities": [
    get("/profiles/alice/activities?limit=2"),
    (previous) => get(`/profiles/alice/activities?limit=2&${again(previous)}`),
  ],
  "profiles/activities of a type": [
    get("/profiles/alice/activities?activityTypes=level_up,nonsense"),
  ],
  "profiles/activities of nobody": [get("/profiles/nobody/activities")],
  "profiles/activities bad limit": [
    get("/profiles/alice/activities?limit=abc"),
  ],
  "profiles/activities bad cursor": [
    get("/profiles/alice/activities?cursor=i-!"),
  ],
  "profiles/account": [get(`/profiles/accounts/${ID.alice}`)],
  "profiles/account unknown": [get(`/profiles/accounts/${ID.erin}`)],
  "profiles/account invalid id": [get("/profiles/accounts/short")],
  "profiles/account activities": [
    get(`/profiles/accounts/${ID.alice}/activities`),
  ],

  "models/player": [get("/profiles/models/Alice")],
  "models/player unchanged": [
    get("/profiles/models/alice?again", { "if-none-match": MODEL_ETAG }),
  ],
  "models/player without one": [get("/profiles/models/bob")],
  "models/pet": [get("/profiles/models/alice/pet")],
  "models/pet without one": [get("/profiles/models/bob/pet")],

  "groups/group": [get("/groups/the%20duo")],
  "groups/group unknown": [get("/groups/nobody")],
  "groups/activities": [get("/groups/the%20duo/activities")],
  "groups/activities page 2": [get("/groups/the%20duo/activities?page=2")],
  "groups/activities unknown": [get("/groups/nobody/activities")],

  "hiscores/player": [get("/hiscores/normal/Alice")],
  "hiscores/hardcore main": [get("/hiscores/hardcore_main/Alice")],
  "hiscores/down": [get("/hiscores/ironman/Broken")],
  "hiscores/unknown leaderboard": [get("/hiscores/fastest/Alice")],
  "hiscores/batch": [askHiscores(["Alice", "Nobody"])],
  "hiscores/batch invalid": [askHiscores([])],

  "site/manifest": [get("/manifest")],
  "site/metrics": [get("/metrics")],
  "site/example clan": [get("/metrics/example-clan")],
  "site/event before the first count": [get("/metrics/event-leaderboards")],
  "site/event": [{ cron: "0 * * * *" }, get("/metrics/event-leaderboards")],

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
  "v1/account": v1("/accounts/alice"),
  "v1/account unknown": v1("/accounts/nobody"),
  "v1/skills": v1("/accounts/alice/skills"),
  "v1/quests": v1("/accounts/alice/quests"),
  "v1/achievement diaries": v1("/accounts/alice/achievement-diaries"),
  "v1/combat achievements": v1("/accounts/alice/combat-achievements"),
  "v1/combat achievement tasks": v1(
    "/accounts/alice/combat-achievements/tasks",
  ),
  "v1/collection log": v1("/accounts/alice/collection-log"),
  "v1/collection log tab": v1("/accounts/alice/collection-log/raids"),
  "v1/collection log tab unknown": v1("/accounts/alice/collection-log/nope"),
  "v1/collection log page": v1("/accounts/alice/collection-log/bosses/zulrah"),
  "v1/collection log page unknown": v1(
    "/accounts/alice/collection-log/bosses/nope",
  ),
  "v1/personal bests": v1("/accounts/alice/personal-bests"),
  "v1/kill counts": v1("/accounts/alice/kill-counts"),
  "v1/activities": [
    get("/v1/accounts/alice/activities?limit=2"),
    (previous) =>
      get(`/v1/accounts/alice/activities?limit=2&${again(previous)}`),
  ],
  "v1/activities bad limit": v1("/accounts/alice/activities?limit=1000"),
  "v1/activities bad cursor": v1("/accounts/alice/activities?cursor=i-!"),
  "v1/model": v1("/accounts/alice/model"),
  "v1/model without one": v1("/accounts/bob/model"),
  "v1/pet model": v1("/accounts/alice/model/pet"),
  "v1/full profile": v1("/accounts/alice/full"),
  "v1/group": v1("/groups/the%20duo"),
  "v1/group unknown": v1("/groups/nobody"),
  "v1/group collection log": v1("/groups/the%20duo/collection-log"),
  "v1/group activities": v1("/groups/the%20duo/activities"),
  "v1/drop rates": v1("/drop-rates"),
  "v1/drop rates of an item": v1("/drop-rates/12921"),
  "v1/drop rates of an unknown item": v1("/drop-rates/1"),
  "v1/drop rates invalid item": v1("/drop-rates/abc"),
  "v1/drop rates rate limited": [hitRateLimit, ...v1("/drop-rates")],
  "v1/docs": v1("/docs"),
  "v1/unknown path": v1("/nope"),
  "v1/unknown path under accounts": v1("/accounts/alice/nope"),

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
