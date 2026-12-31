import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { readdirSync } from "node:fs";
import path from "node:path";
import { expect, vi } from "vitest";

import {
  Recorder,
  type Step,
  del,
  get,
  post,
  postForm,
} from "./testing/recorder.ts";
import { BANNER, ID, LOGO, uuid } from "./testing/seed.ts";
import { hitRateLimit, signLikeDiscord } from "./testing/world.ts";

// Drawing needs the WebAssembly of a Worker, so a card is the HTML it is drawn
// from. Without the player, as how a PNG is made smaller differs per machine.
vi.mock("@runeprofile/image-renderer", () => ({
  renderPng: async (html: string) =>
    new TextEncoder().encode(html.replace(/data:[^"')]+/g, "data:")),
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

const v1 = (path: string) => [get(`/v1${path}`)];

const interaction = (body: object) => {
  const call = post("/discord", body);
  return {
    ...call,
    headers: signLikeDiscord(JSON.stringify(body)),
  };
};

const COMMAND = 2;
const AUTOCOMPLETE = 4;

const watch = (
  type: number,
  group: string,
  name: string,
  options: { readonly [name: string]: string } = {},
) =>
  interaction({
    type,
    channel: { id: "new-channel" },
    data: {
      type: 1,
      name: "watch",
      options: [
        {
          type: 2,
          name: group,
          options: [
            {
              type: 1,
              name,
              options: Object.entries(options).map(([name, value]) => ({
                type: 3,
                name,
                value,
                ...(type === AUTOCOMPLETE && { focused: true }),
              })),
            },
          ],
        },
      ],
    },
  });

const simulated = {
  rsn: "Alice",
  accountType: 4,
  activities: [
    { type: "valuable_drop", data: { itemId: 20997, value: 1_400_000_000 } },
  ],
};
const simulate = (more: object = {}) =>
  post("/simulate/discord", {
    ...simulated,
    channelId: "test-channel",
    ...more,
  });
const previewCard = post("/simulate/discord/card-preview", simulated);
const news = {
  achievementDiaryTiers: [],
  items: {},
  quests: {},
  skills: { Attack: 1_000_000 },
};
const carol = { ...news, id: ID.carol, username: "Carol", accountType: 0 };
/** So nothing is looked up on the hiscores. */
const withKills = { killCounts: { zulrah: 5 } };
const drop = {
  type: "valuable_drop",
  data: { itemId: 20997, value: 1_400_000_000 },
};
const file = (name: string, text = "glTF-new") => new File([text], name);

const recordings: Readonly<Record<string, ReadonlyArray<Step>>> = {
  "sync/new player": [
    post("/profiles", {
      ...news,
      ...withKills,
      id: ID.erin,
      username: "<img=22>Erin",
      accountType: 0,
      items: { 12921: 1 },
      clan: { name: "The Pax", rank: 10, icon: 1, title: "Member" },
      eventSource: "manual",
    }),
  ],
  "sync/progress": [
    post("/profiles", {
      id: ID.alice,
      username: "Alice",
      accountType: 4,
      clan: { name: "The Pax", rank: 126, icon: 1, title: "Owner" },
      groupName: "The Duo",
      gimGroupSize: 3,
      achievementDiaryTiers: [
        { areaId: 1, tierIndex: 0, completedCount: 10 },
        { areaId: 1, tierIndex: 1, completedCount: 4 },
      ],
      combatAchievementTiers: { 1: 3 },
      combatAchievementVarps: { 3116: 7 },
      items: { 12922: 2, 20997: 1 },
      itemDeltas: { 12921: 1, 12936: 1 },
      quests: { 6: 2, 10: 2 },
      skills: { Attack: 13_034_431, Slayer: 5_500_000 },
      killCounts: { zulrah: 500 },
      personalBests: { zulrah: 54 },
    }),
  ],
  "sync/kill counts from the hiscores": [post("/profiles", carol)],
  "sync/name of someone who stopped playing": [
    post("/profiles", { ...carol, ...withKills, username: "Dan" }),
  ],
  "sync/name of an active player": [
    post("/profiles", { ...carol, ...withKills, username: "Alice" }),
  ],
  "sync/new name": [
    post("/profiles", {
      ...news,
      ...withKills,
      id: ID.dan,
      username: "Danny",
      accountType: 0,
    }),
  ],
  "sync/what the game says about the clan": [
    post("/profiles", {
      ...carol,
      ...withKills,
      clan: {
        name: "The Pax",
        rank: 10,
        icon: -1,
        title: "Member",
        joinedOn: "2024-03-09",
        owner: "Alice",
      },
    }),
  ],
  "sync/unusable clan details": [
    post("/profiles", {
      ...carol,
      ...withKills,
      clan: {
        name: "The Pax",
        rank: 10,
        icon: 1,
        title: "Member",
        joinedOn: "yesterday",
        owner: null,
      },
    }),
  ],
  "sync/invalid": [post("/profiles", { id: "short", items: [] })],
  "sync/not json": [{ ...post("/profiles", {}), body: "{" }],
  "plugin/boss records": [
    post("/profiles/boss-records", {
      id: ID.alice,
      killCounts: { zulrah: 500, vorkath: 3 },
      personalBests: { zulrah: 50.4, broken: -1 },
    }),
  ],
  "plugin/boss records unknown account": [
    post("/profiles/boss-records", { id: ID.erin, killCounts: {} }),
  ],
  "plugin/default clog page": [
    post("/profiles/set-default-clog-page", { id: ID.bob, page: "Vorkath" }),
  ],
  "plugin/default clog page unknown account": [
    post("/profiles/set-default-clog-page", { id: ID.erin, page: "Vorkath" }),
  ],
  "plugin/default clog page invalid": [
    post("/profiles/set-default-clog-page", { id: ID.bob }),
  ],
  "plugin/valuable drop": [
    post("/profiles/activities", { id: ID.alice, activities: [drop] }),
  ],
  "plugin/valuable drop unknown account": [
    post("/profiles/activities", { id: ID.erin, activities: [drop] }),
  ],
  "plugin/valuable drop other type": [
    post("/profiles/activities", {
      id: ID.alice,
      activities: [{ type: "maxed", data: {} }],
    }),
  ],
  "plugin/delete activity": [
    del(`/profiles/accounts/${ID.alice}/activities/${uuid(1)}`),
  ],
  "plugin/delete activity of another player": [
    del(`/profiles/accounts/${ID.bob}/activities/${uuid(1)}`),
  ],
  "plugin/delete profile": [del(`/profiles/${ID.alice}`)],
  "plugin/delete profile unknown": [del(`/profiles/${ID.erin}`)],

  "models/upload": [
    postForm("/profiles/models", {
      accountId: ID.alice,
      model: file("player.glb"),
      petModel: file("pet.ply", "ply"),
    }),
  ],
  "models/upload without a pet": [
    postForm("/profiles/models", { accountId: ID.alice, model: file("p.glb") }),
  ],
  "models/upload wrong file": [
    postForm("/profiles/models", { accountId: ID.alice, model: file("p.exe") }),
  ],
  "models/upload unknown account": [
    postForm("/profiles/models", { accountId: ID.erin, model: file("p.glb") }),
  ],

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

  "discord/ping": [interaction({ type: 1 })],
  "discord/unsigned": [post("/discord", { type: 1 })],
  "discord/watch a player": [
    watch(COMMAND, "player", "add", { rsn: "Bob" }),
    watch(COMMAND, "player", "list"),
    watch(COMMAND, "player", "remove", { rsn: "Bob" }),
  ],
  "discord/watch an unknown player": [
    watch(COMMAND, "player", "add", { rsn: "Nobody" }),
  ],
  "discord/watch a clan": [
    watch(COMMAND, "clan", "add", { clan: "The Pax" }),
    watch(COMMAND, "clan", "list"),
  ],
  "discord/filter": [
    watch(COMMAND, "filter", "block", { activity: "maxed" }),
    watch(COMMAND, "filter", "list"),
  ],
  "discord/autocomplete": [watch(AUTOCOMPLETE, "player", "add", { rsn: "a" })],
  "discord/simulate embeds": [simulate()],
  "discord/simulate cards": [simulate({ format: "cards", badge: "supporter" })],
  "discord/simulate in production": [{ ...simulate(), isOfPublicBot: true }],
  "discord/simulate invalid": [post("/simulate/discord", {})],
  "discord/card preview": [previewCard],
  "discord/card preview in production": [
    { ...previewCard, isOfPublicBot: true },
  ],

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
