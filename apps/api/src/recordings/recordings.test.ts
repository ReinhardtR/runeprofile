import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { readdirSync } from "node:fs";
import path from "node:path";
import { expect, vi } from "vitest";

import { listOf } from "../testing/clan-lists.ts";
import {
  Recorder,
  type Step,
  del,
  get,
  post,
  postForm,
} from "./testing/recorder.ts";
import {
  BANNER,
  EXPIRED_LINK,
  ID,
  LOGIN_LINK,
  LOGO,
  uuid,
} from "./testing/seed.ts";
import {
  MODEL_ETAG,
  hitRateLimit,
  logIn,
  patreonNews,
  signLikeDiscord,
} from "./testing/world.ts";

// Drawing needs the WebAssembly of a Worker, so a card is the HTML it is drawn
// from. Without the player, as how a PNG is made smaller differs per machine.
vi.mock("@runeprofile/image-renderer", () => ({
  renderPng: async (html: string) =>
    new TextEncoder().encode(html.replace(/data:[^"')]+/g, "data:")),
}));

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

const LOOK = { nameEffect: "frost", panelTheme: "blossom" };
const LINKS = JSON.stringify({ website: "example.org" });

/** Only its size is looked at. */
const png = (width: number) => {
  const view = new DataView(new ArrayBuffer(24));
  [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, width, 256].forEach((value, i) =>
    view.setUint32(i * 4, value),
  );
  return new File([view.buffer], "logo.png", { type: "image/png" });
};

const startPatreon = (username: string) =>
  post("/customize/patreon/start", { username });
const finishPatreon: Step = ({ url }) =>
  post("/customize/patreon/finish", {
    code: "code",
    state: new URL(String(url)).searchParams.get("state"),
  });

const clanList = (names: ReadonlyArray<string>) => ({
  id: ID.alice,
  ...listOf(names, { ranks: { Bob: 5 } }),
});
const decideOnSync = (decision: "confirm" | "dismiss" | "undo", id: number) =>
  post(`/customize/clan/syncs/${decision}`, { username: "Alice", id });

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

/** What the API gave out before Effect, for the seeded players. */
const RELEASED_CURSORS = {
  /** The Twisted bow of Bob. */
  drop: "t-het8dlxxc0_i-000006e9qgIBwlETwRC4yO",
  /** The Pet Snakeling of Alice. */
  pet: "t-hes4opm2o0_i-000003K4w5zDJw8ckBKoMK",
  alice: "r-3i_u-Alice",
};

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
const manyLevels = {
  activities: Array.from({ length: 11 }, (_, i) => ({
    type: "level_up",
    data: { name: "Attack", level: 60 + i },
  })),
};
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
const dropRequest = {
  id: ID.alice,
  activities: [drop, drop],
  requestId: uuid(900),
};
const file = (name: string, text = "glTF-new") => new File([text], name);

const recordings: Readonly<Record<string, ReadonlyArray<Step>>> = {
  "profiles/search": [get("/profiles?q=A")],
  "profiles/search without a term": [get("/profiles")],
  "profiles/search rate limited": [hitRateLimit, get("/profiles?q=a")],
  "clans/search": [get("/search/clans-and-groups?q=The%20Pax")],
  "clans/that support us": [get("/search/supporting-clans")],
  "clans/list before the first count": [get("/search/clan-list")],
  "clans/list": [{ cron: "0 * * * *" }, get("/search/clan-list?page=1")],
  "clans/search rate limited": [
    hitRateLimit,
    get("/search/clans-and-groups?q=The%20Pax"),
  ],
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
  "site/event before the first count": [get("/frontpage/leaderboards")],
  "site/event": [{ cron: "0 * * * *" }, get("/frontpage/leaderboards")],
  "site/event at its old address": [get("/metrics/event-leaderboards")],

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
  "plugin/valuable drop sent again": [
    post("/profiles/activities", dropRequest),
    post("/profiles/activities", dropRequest),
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
  "clans/without a list": [get("/clans/the%20pax/without-profile")],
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
  "discord/simulate many at once": [
    simulate(manyLevels),
    post("/simulate/discord/card-preview", { ...simulated, ...manyLevels }),
  ],
  "discord/simulate in production": [{ ...simulate(), isOfPublicBot: true }],
  "discord/simulate invalid": [post("/simulate/discord", {})],
  "discord/card preview": [previewCard],
  "discord/card preview in production": [
    { ...previewCard, isOfPublicBot: true },
  ],

  "customize/link": [post("/customize/link", { id: ID.bob })],
  "customize/link to the clan page": [
    post("/customize/link", { id: ID.alice, page: "clan" }),
  ],
  "customize/link unknown account": [post("/customize/link", { id: ID.erin })],
  "customize/link rate limited": [
    hitRateLimit,
    post("/customize/link", { id: ID.bob }),
  ],
  "customize/changes rate limited": [
    hitRateLimit,
    post("/customize/look", { username: "Alice", look: {} }),
    post("/customize/patreon/disconnect", { username: "Alice" }),
  ],
  "customize/log in and out": [
    post("/customize/session", { token: LOGIN_LINK }),
    get("/customize/session"),
    { method: "POST", path: "/customize/logout" },
    get("/customize/session"),
    post("/customize/session", { token: LOGIN_LINK }),
  ],
  "customize/log in with an expired link": [
    post("/customize/session", { token: EXPIRED_LINK }),
  ],
  "customize/session": [logIn("alice"), get("/customize/session")],
  "customize/look": [
    logIn("alice"),
    post("/customize/look", { username: "Alice", look: LOOK }),
  ],
  "customize/look without support": [
    logIn("carol"),
    post("/customize/look", { username: "Carol", look: LOOK }),
  ],
  "customize/look of another profile": [
    logIn("alice"),
    post("/customize/look", { username: "Bob", look: LOOK }),
  ],
  "customize/look that does not exist": [
    logIn("alice"),
    post("/customize/look", { username: "Alice", look: { backdrop: "x" } }),
  ],
  "customize/look logged out": [
    post("/customize/look", { username: "Alice", look: LOOK }),
  ],
  "customize/clan": [logIn("alice"), get("/customize/clan")],
  "customize/clan of a member": [logIn("bob"), get("/customize/clan")],
  "customize/clan logged out": [get("/customize/clan")],
  "customize/clan save": [
    logIn("alice"),
    postForm("/customize/clan", {
      username: "Alice",
      links: LINKS,
      logo: png(256),
      banner: "",
    }),
    get("/clans/the%20pax?limit=1"),
  ],
  "customize/clan first save": [
    logIn("alice"),
    { table: "clan_looks" },
    postForm("/customize/clan", { username: "Alice", links: LINKS }),
  ],
  "customize/clan save wrong size": [
    logIn("alice"),
    postForm("/customize/clan", {
      username: "Alice",
      links: LINKS,
      logo: png(9),
    }),
  ],
  "customize/clan save by a member": [
    logIn("bob"),
    postForm("/customize/clan", { username: "Bob", links: LINKS }),
  ],
  "customize/clan save without support": [
    logIn("carol"),
    postForm("/customize/clan", { username: "Carol", links: LINKS }),
  ],

  "customize/clan claim": [
    logIn("alice"),
    { table: "clans" },
    post("/customize/clan/claim", { username: "Alice" }),
  ],
  "customize/clan claim by a member": [
    logIn("bob"),
    post("/customize/clan/claim", { username: "Bob" }),
  ],
  "customize/clan staff": [
    logIn("alice"),
    post("/customize/clan/staff", {
      username: "Alice",
      member: "bob",
      isStaff: true,
    }),
    logIn("bob"),
    get("/customize/clan"),
    logIn("alice"),
    post("/customize/clan/staff", {
      username: "Alice",
      member: "Bob",
      isStaff: false,
    }),
  ],
  "customize/clan staff from another clan": [
    logIn("alice"),
    post("/customize/clan/staff", {
      username: "Alice",
      member: "Carol",
      isStaff: true,
    }),
  ],

  "plugin/clan list": [
    post("/clans/sync", clanList(["Alice", "Bob", "Newcomer"])),
    logIn("alice"),
    get("/customize/clan/syncs"),
    decideOnSync("confirm", 1),
    post("/clans/sync", clanList(["Alice"])),
    decideOnSync("undo", 3),
    get("/customize/clan/syncs"),
    post("/clans/sync", clanList(["Alice"])),
    decideOnSync("dismiss", 4),
  ],
  "plugin/clan list by a member": [
    post("/clans/sync", { ...clanList(["Alice", "Bob"]), id: ID.bob }),
  ],
  "plugin/who a member sees": [
    post("/clans/check", clanList(["Alice", "Bob"])),
    post("/clans/check", { id: ID.erin, clanName: "The Pax", members: [] }),
  ],
  "plugin/my clan": [
    post("/clans/mine", { id: ID.alice }),
    post("/clans/mine", { id: ID.bob }),
  ],

  "patreon/connect": [
    { table: "supporters" },
    logIn("dan"),
    startPatreon("Dan"),
    finishPatreon,
  ],
  "patreon/connect a third profile": [
    logIn("carol"),
    startPatreon("Carol"),
    finishPatreon,
    post("/customize/patreon/replace", { username: "Carol", replace: "Bob" }),
  ],
  "patreon/connect with another state": [
    logIn("carol"),
    startPatreon("Carol"),
    post("/customize/patreon/finish", { code: "code", state: "other" }),
  ],
  "patreon/connect not set up": [
    logIn("carol"),
    { ...startPatreon("Carol"), isWithoutPatreon: true },
  ],
  "patreon/connect logged out": [startPatreon("Carol")],
  "patreon/replace without connecting": [
    logIn("carol"),
    post("/customize/patreon/replace", { username: "Carol", replace: "Bob" }),
  ],
  "patreon/disconnect": [
    logIn("alice"),
    post("/customize/patreon/disconnect", { username: "Alice" }),
  ],
  "patreon/webhook new member": [
    patreonNews("members:pledge:create", "patron-9", ["supporter-tier"]),
  ],
  "patreon/webhook other tier": [
    patreonNews("members:update", "patron-1", ["supporter-tier"]),
  ],
  "patreon/webhook member left": [
    patreonNews("members:delete", "patron-1", ["clan-tier"]),
  ],
  "patreon/webhook unsigned": [post("/patreon/webhook", {})],

  "v1/clan": v1("/clans/the%20pax"),
  "v1/clan unknown": v1("/clans/nobody"),
  "v1/clan released cursor": v1(
    `/clans/the%20pax?limit=1&cursor=${RELEASED_CURSORS.alice}`,
  ),
  "v1/clan highlights": v1("/clans/the%20pax/highlights"),
  "v1/clan activities": v1("/clans/the%20pax/activities"),
  "v1/clan activities released cursor": v1(
    `/clans/the%20pax/activities?direction=prev&cursor=${RELEASED_CURSORS.drop}`,
  ),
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
  "v1/activities released cursor": v1(
    `/accounts/alice/activities?limit=2&cursor=${RELEASED_CURSORS.pet}`,
  ),
  "v1/model": v1("/accounts/alice/model"),
  "v1/model without one": v1("/accounts/bob/model"),
  "v1/pet model": v1("/accounts/alice/model/pet"),
  "v1/full profile": v1("/accounts/alice/full"),
  "v1/group": v1("/groups/the%20duo"),
  "v1/group unknown": v1("/groups/nobody"),
  "v1/group collection log": v1("/groups/the%20duo/collection-log"),
  "v1/group activities": v1("/groups/the%20duo/activities"),
  "v1/group activities released cursor": v1(
    `/groups/the%20duo/activities?limit=2&cursor=${RELEASED_CURSORS.drop}`,
  ),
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
