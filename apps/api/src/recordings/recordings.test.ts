import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import {
  BANNER,
  EXPIRED_LINK,
  ID,
  LOGIN_LINK,
  LOGO,
  MODEL_ETAG,
  type Step,
  answered,
  claimClan,
  countEvent,
  del,
  empty,
  get,
  hitRateLimit,
  interaction,
  leaks,
  logIn,
  patreonNews,
  play,
  post,
  postForm,
  routes,
  setEnv,
  start,
  uuid,
} from "~/recordings/harness";

/**
 * What every route answers today, in `recorded/`. A change you meant to make is
 * recorded with `pnpm test:record`, and the diff shows what it does.
 */

beforeAll(start, 60_000);
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const RECORDED = path.join(import.meta.dirname, "recorded");
const files: string[] = [];

/** Each one starts on a fresh database. */
function record(name: string, ...steps: Step[]) {
  const file = `${name.replaceAll(" ", "-")}.txt`;
  files.push(file);
  test(name, async () => {
    const played = await play(steps);
    await expect(played).toMatchFileSnapshot(path.join(RECORDED, file));
  });
}

const SITE = { origin: "https://runeprofile.com" };
const OTHER_SITE = { origin: "https://example.com" };
const preflight = (url: string, headers: Record<string, string>): Step => ({
  method: "OPTIONS",
  path: url,
  headers: { "access-control-request-method": "GET", ...headers },
});

/* ---------- profiles: reading ---------- */

record("profiles/search", get("/profiles?q=A"));
record("profiles/search without a term", get("/profiles"));
record("profiles/search rate limited", hitRateLimit, get("/profiles?q=a"));
record("profiles/profile", get("/profiles/alice"));
record("profiles/profile again", get("/profiles/bob"), get("/profiles/bob"));
record("profiles/profile unknown", get("/profiles/nobody"));
record("profiles/profile invalid name", get("/profiles/much-too-long-name"));
record("profiles/profile from our site", get("/profiles/carol", SITE));
record(
  "profiles/profile from another site",
  get("/profiles/carol", OTHER_SITE),
);
record("profiles/preflight", preflight("/profiles/alice", SITE));
record("profiles/clog page", get("/profiles/alice/collection-log/zulrah"));
record("profiles/clog page unknown", get("/profiles/alice/collection-log/x"));
record(
  "profiles/clog page of nobody",
  get("/profiles/nobody/collection-log/zulrah"),
);
record(
  "profiles/activities",
  get("/profiles/alice/activities?limit=2"),
  ({ nextCursor }) =>
    get(`/profiles/alice/activities?limit=2&cursor=${nextCursor}`),
);
record(
  "profiles/activities of a type",
  get("/profiles/alice/activities?activityTypes=level_up,nonsense"),
);
record("profiles/activities of nobody", get("/profiles/nobody/activities"));
record(
  "profiles/activities bad limit",
  get("/profiles/alice/activities?limit=abc"),
);
record(
  "profiles/activities bad cursor",
  get("/profiles/alice/activities?cursor=i-!"),
);
record("profiles/account", get(`/profiles/accounts/${ID.alice}`));
record("profiles/account unknown", get(`/profiles/accounts/${ID.erin}`));
record("profiles/account invalid id", get("/profiles/accounts/short"));
record(
  "profiles/account activities",
  get(`/profiles/accounts/${ID.alice}/activities`),
);

/* ---------- profiles: the plugin ---------- */

const news = {
  achievementDiaryTiers: [],
  items: {},
  quests: {},
  skills: { Attack: 1_000_000 },
};
const carol = { ...news, id: ID.carol, username: "Carol", accountType: 0 };
/** So nothing is looked up on the hiscores. */
const withKills = { killCounts: { zulrah: 5 } };

record(
  "sync/new player",
  post("/profiles", {
    ...news,
    ...withKills,
    id: ID.erin,
    username: "<img=22>Erin",
    accountType: 0,
    items: { 12921: 1 },
    clan: { name: "The Pax", rank: 10, icon: 1, title: "Member", owner: null },
    eventSource: "manual",
  }),
);
record(
  "sync/progress",
  post("/profiles", {
    id: ID.alice,
    username: "Alice",
    accountType: 4,
    clan: {
      name: "The Pax",
      rank: 126,
      icon: 1,
      title: "Owner",
      owner: "Alice",
    },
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
);
record("sync/kill counts from the hiscores", post("/profiles", carol));
record(
  "sync/name of someone who stopped playing",
  post("/profiles", { ...carol, ...withKills, username: "Dan" }),
);
record(
  "sync/name of an active player",
  post("/profiles", { ...carol, ...withKills, username: "Alice" }),
);
record(
  "sync/new name",
  post("/profiles", {
    ...news,
    ...withKills,
    id: ID.dan,
    username: "Danny",
    accountType: 0,
  }),
);
record(
  "sync/what the game says about the clan",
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
);
record(
  "sync/unusable clan details",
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
);
record("sync/invalid", post("/profiles", { id: "short", items: [] }));
record("sync/not json", { ...post("/profiles"), body: "{" });
record(
  "plugin/boss records",
  post("/profiles/boss-records", {
    id: ID.alice,
    killCounts: { zulrah: 500, vorkath: 3 },
    personalBests: { zulrah: 50.4, broken: -1 },
  }),
);
record(
  "plugin/boss records unknown account",
  post("/profiles/boss-records", { id: ID.erin, killCounts: {} }),
);
record(
  "plugin/default clog page",
  post("/profiles/set-default-clog-page", { id: ID.bob, page: "Vorkath" }),
);
record(
  "plugin/default clog page unknown account",
  post("/profiles/set-default-clog-page", { id: ID.erin, page: "Vorkath" }),
);
record(
  "plugin/default clog page invalid",
  post("/profiles/set-default-clog-page", { id: ID.bob }),
);
const drop = {
  type: "valuable_drop",
  data: { itemId: 20997, value: 1_400_000_000 },
};
record(
  "plugin/valuable drop",
  post("/profiles/activities", { id: ID.alice, activities: [drop] }),
);
record(
  "plugin/valuable drop unknown account",
  post("/profiles/activities", { id: ID.erin, activities: [drop] }),
);
record(
  "plugin/valuable drop other type",
  post("/profiles/activities", {
    id: ID.alice,
    activities: [{ type: "maxed", data: {} }],
  }),
);
record(
  "plugin/delete activity",
  del(`/profiles/accounts/${ID.alice}/activities/${uuid(1)}`),
);
record(
  "plugin/delete activity of another player",
  del(`/profiles/accounts/${ID.bob}/activities/${uuid(1)}`),
);
record("plugin/delete profile", del(`/profiles/${ID.alice}`));
record("plugin/delete profile unknown", del(`/profiles/${ID.erin}`));

/* ---------- models ---------- */

const file = (name: string, text = "glTF-new") => new File([text], name);
record("models/player", get("/profiles/models/Alice"));
record("models/player unchanged", get("/profiles/models/alice"), () =>
  get("/profiles/models/alice?again", { "if-none-match": MODEL_ETAG }),
);
record("models/player without one", get("/profiles/models/bob"));
record("models/pet", get("/profiles/models/alice/pet"));
record("models/pet without one", get("/profiles/models/bob/pet"));
record(
  "models/upload",
  postForm("/profiles/models", {
    accountId: ID.alice,
    model: file("player.glb"),
    petModel: file("pet.ply", "ply"),
  }),
);
record(
  "models/upload without a pet",
  postForm("/profiles/models", { accountId: ID.alice, model: file("p.glb") }),
);
record(
  "models/upload wrong file",
  postForm("/profiles/models", { accountId: ID.alice, model: file("p.exe") }),
);
record(
  "models/upload unknown account",
  postForm("/profiles/models", { accountId: ID.erin, model: file("p.glb") }),
);

/* ---------- clans and groups ---------- */

record("clans/clan", get("/clans/the%20pax?limit=1"), ({ nextCursor }) =>
  get(`/clans/the%20pax?limit=1&cursor=${nextCursor}`),
);
record("clans/clan unknown", get("/clans/nobody"));
record("clans/clan bad cursor", get("/clans/the%20pax?cursor=u-%25E0"));
record("clans/members", get("/clans/the%20pax/members"));
record(
  "clans/moments",
  get("/clans/the%20pax/moments"),
  get("/clans/the%20pax/moments?again"),
);
record("clans/activities", get("/clans/the%20pax/activities?limit=2"));
record("clans/image", get(`/clan-images/${LOGO}`, OTHER_SITE));
record("clans/image jpg", get(`/clan-images/${BANNER}`));
record("clans/image unknown", get(`/clan-images/${LOGO.replace("1", "2")}`));
record("clans/image invalid name", get("/clan-images/alice"));
record("groups/group", get("/groups/the%20duo"));
record("groups/group unknown", get("/groups/nobody"));
record("groups/activities", get("/groups/the%20duo/activities"));
record("groups/activities page 2", get("/groups/the%20duo/activities?page=2"));
record("groups/activities unknown", get("/groups/nobody/activities"));

/* ---------- hiscores, manifest, metrics ---------- */

record("hiscores/player", get("/hiscores/normal/Alice"));
record("hiscores/hardcore main", get("/hiscores/hardcore_main/Alice"));
record("hiscores/down", get("/hiscores/ironman/Broken"));
record("hiscores/unknown leaderboard", get("/hiscores/fastest/Alice"));
record(
  "hiscores/batch",
  post("/hiscores/batch", {
    usernames: ["Alice", "Nobody"],
    leaderboard: "normal",
  }),
);
record(
  "hiscores/batch invalid",
  post("/hiscores/batch", { usernames: [], leaderboard: "normal" }),
);
record("site/manifest", get("/manifest"));
record("site/metrics", get("/metrics"));
record("site/example clan", get("/metrics/example-clan"));
record("site/event before the first count", get("/metrics/event-leaderboards"));
record("site/event", countEvent, get("/metrics/event-leaderboards"));
record("site/unknown path", get("/nope"));
record("site/wrong method", post("/manifest"));

/* ---------- customize ---------- */

const look = { nameEffect: "frost", panelTheme: "blossom" };

record("customize/link", post("/customize/link", { id: ID.bob }));
record(
  "customize/link to the clan page",
  post("/customize/link", { id: ID.alice, page: "clan" }),
);
record(
  "customize/link unknown account",
  post("/customize/link", { id: ID.erin }),
);
record(
  "customize/link rate limited",
  hitRateLimit,
  post("/customize/link", { id: ID.bob }),
);
record(
  "customize/log in and out",
  post("/customize/session", { token: LOGIN_LINK }),
  get("/customize/session"),
  post("/customize/logout"),
  get("/customize/session"),
  post("/customize/session", { token: LOGIN_LINK }),
);
record(
  "customize/log in with an expired link",
  post("/customize/session", { token: EXPIRED_LINK }),
);
record("customize/session", logIn("alice"), get("/customize/session"));
record(
  "customize/look",
  logIn("alice"),
  post("/customize/look", { username: "Alice", look }),
);
record(
  "customize/look without support",
  logIn("carol"),
  post("/customize/look", { username: "Carol", look }),
);
record(
  "customize/look of another profile",
  logIn("alice"),
  post("/customize/look", { username: "Bob", look }),
);
record(
  "customize/look that does not exist",
  logIn("alice"),
  post("/customize/look", { username: "Alice", look: { backdrop: "x" } }),
);
record(
  "customize/look logged out",
  post("/customize/look", { username: "Alice", look }),
);

/** Only its size is looked at. */
const png = (width: number) => {
  const view = new DataView(new ArrayBuffer(24));
  [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, width, 256].forEach((value, i) =>
    view.setUint32(i * 4, value),
  );
  return new File([view.buffer], "logo.png", { type: "image/png" });
};
const links = JSON.stringify({ website: "example.org" });

record("customize/clan", logIn("alice"), get("/customize/clan"));
record("customize/clan of a member", logIn("bob"), get("/customize/clan"));
record("customize/clan logged out", get("/customize/clan"));
record(
  "customize/clan save",
  claimClan,
  logIn("alice"),
  postForm("/customize/clan", {
    username: "Alice",
    links,
    logo: png(256),
    banner: "",
  }),
  get("/clans/the%20pax?limit=1"),
);
record(
  "customize/clan first save",
  claimClan,
  logIn("alice"),
  empty("clan_looks"),
  postForm("/customize/clan", { username: "Alice", links }),
);
record(
  "customize/clan save wrong size",
  claimClan,
  logIn("alice"),
  postForm("/customize/clan", { username: "Alice", links, logo: png(9) }),
);
record(
  "customize/clan save by a member",
  logIn("bob"),
  postForm("/customize/clan", { username: "Bob", links }),
);
record(
  "customize/clan save without support",
  claimClan,
  logIn("alice"),
  empty("supporters"),
  postForm("/customize/clan", { username: "Alice", links }),
);

record(
  "customize/clan claim",
  logIn("alice"),
  post("/customize/clan/claim", { username: "Alice" }),
);
const setStaff = (member: string, isStaff: boolean) =>
  post("/customize/clan/staff", { username: "Alice", member, isStaff });
record(
  "customize/clan staff",
  claimClan,
  logIn("alice"),
  setStaff("Bob", true),
  setStaff("Bob", false),
  setStaff("Carol", true),
);

/* ---------- patreon ---------- */

const startPatreon = (username: string) =>
  post("/customize/patreon/start", { username });
const finishPatreon = ({ url }: { url: string }) =>
  post("/customize/patreon/finish", {
    code: "code",
    state: new URL(url).searchParams.get("state"),
  });

record(
  "patreon/connect",
  empty("supporters"),
  logIn("dan"),
  startPatreon("Dan"),
  finishPatreon,
);
record(
  "patreon/connect a third profile",
  logIn("carol"),
  startPatreon("Carol"),
  finishPatreon,
  post("/customize/patreon/replace", { username: "Carol", replace: "Bob" }),
);
record(
  "patreon/connect with another state",
  logIn("carol"),
  startPatreon("Carol"),
  post("/customize/patreon/finish", { code: "code", state: "other" }),
);
record(
  "patreon/connect not set up",
  logIn("carol"),
  setEnv({ PATREON_CLIENT_ID: "" }),
  startPatreon("Carol"),
);
record("patreon/connect logged out", startPatreon("Carol"));
record(
  "patreon/replace without connecting",
  logIn("carol"),
  post("/customize/patreon/replace", { username: "Carol", replace: "Bob" }),
);
record(
  "patreon/disconnect",
  logIn("alice"),
  post("/customize/patreon/disconnect", { username: "Alice" }),
);
record(
  "patreon/webhook new member",
  patreonNews("members:pledge:create", "patron-9", ["supporter-tier"]),
);
record(
  "patreon/webhook other tier",
  patreonNews("members:update", "patron-1", ["supporter-tier"]),
);
record(
  "patreon/webhook member left",
  patreonNews("members:delete", "patron-1", ["clan-tier"]),
);
record("patreon/webhook unsigned", post("/patreon/webhook", {}));

/* ---------- discord ---------- */

const SUB_COMMAND = 1;
const GROUP = 2;
const TEXT = 3;
const channel = { id: "new-channel" };
const watch =
  (group: string, name: string, options: object[] = []) =>
  () =>
    interaction({
      type: 2,
      channel,
      data: {
        type: 1,
        name: "watch",
        options: [
          {
            type: GROUP,
            name: group,
            options: [{ type: SUB_COMMAND, name, options }],
          },
        ],
      },
    });

record("discord/ping", () => interaction({ type: 1 }));
record("discord/unsigned", post("/discord", { type: 1 }));
record(
  "discord/watch a player",
  watch("player", "add", [{ type: TEXT, name: "rsn", value: "Bob" }]),
  watch("player", "list"),
  watch("player", "remove", [{ type: TEXT, name: "rsn", value: "Bob" }]),
);
record(
  "discord/watch an unknown player",
  watch("player", "add", [{ type: TEXT, name: "rsn", value: "Nobody" }]),
);
record(
  "discord/watch a clan",
  watch("clan", "add", [{ type: TEXT, name: "clan", value: "The Pax" }]),
  watch("clan", "list"),
);
record(
  "discord/filter",
  watch("filter", "block", [{ type: TEXT, name: "activity", value: "maxed" }]),
  watch("filter", "list"),
);
record("discord/autocomplete", () =>
  interaction({
    type: 4,
    channel,
    data: {
      type: 1,
      name: "watch",
      options: [
        {
          type: GROUP,
          name: "player",
          options: [
            {
              type: SUB_COMMAND,
              name: "add",
              options: [{ type: TEXT, name: "rsn", value: "a", focused: true }],
            },
          ],
        },
      ],
    },
  }),
);

const PROD_BOT = "1265357157176705034";
const example = { rsn: "Alice", accountType: 4, activities: [drop] };
record(
  "discord/simulate embeds",
  post("/simulate/discord", { ...example, channelId: "test-channel" }),
);
record(
  "discord/simulate cards",
  post("/simulate/discord", {
    ...example,
    channelId: "test-channel",
    format: "cards",
    badge: "supporter",
  }),
);
record(
  "discord/simulate in production",
  setEnv({ DISCORD_APPLICATION_ID: PROD_BOT }),
  post("/simulate/discord", { ...example, channelId: "test-channel" }),
);
record("discord/simulate invalid", post("/simulate/discord", {}));
record("discord/card preview", post("/simulate/discord/card-preview", example));
record(
  "discord/card preview in production",
  setEnv({ DISCORD_APPLICATION_ID: PROD_BOT }),
  post("/simulate/discord/card-preview", example),
);

/* ---------- the public API ---------- */

const v1 = (name: string, url: string, ...more: string[]) =>
  record(`v1/${name}`, ...[url, ...more].map((each) => get(`/v1${each}`)));

v1("account", "/accounts/alice");
v1("account unknown", "/accounts/nobody");
v1("skills", "/accounts/alice/skills");
v1("quests", "/accounts/alice/quests");
v1("achievement diaries", "/accounts/alice/achievement-diaries");
v1("combat achievements", "/accounts/alice/combat-achievements");
v1("combat achievement tasks", "/accounts/alice/combat-achievements/tasks");
v1("collection log", "/accounts/alice/collection-log");
v1("collection log tab", "/accounts/alice/collection-log/raids");
v1("collection log tab unknown", "/accounts/alice/collection-log/nope");
v1("collection log page", "/accounts/alice/collection-log/bosses/zulrah");
v1("collection log page unknown", "/accounts/alice/collection-log/bosses/nope");
v1("personal bests", "/accounts/alice/personal-bests");
v1("kill counts", "/accounts/alice/kill-counts");
v1("activities bad limit", "/accounts/alice/activities?limit=1000");
v1("activities bad cursor", "/accounts/alice/activities?cursor=i-!");
v1("model", "/accounts/alice/model");
v1("model without one", "/accounts/bob/model");
v1("pet model", "/accounts/alice/model/pet");
v1("full profile", "/accounts/alice/full");
v1("clan", "/clans/the%20pax");
v1("clan unknown", "/clans/nobody");
v1("clan highlights", "/clans/the%20pax/highlights");
v1("clan activities", "/clans/the%20pax/activities");
v1("group", "/groups/the%20duo");
v1("group unknown", "/groups/nobody");
v1("group collection log", "/groups/the%20duo/collection-log");
v1("group activities", "/groups/the%20duo/activities");
v1("drop rates", "/drop-rates");
v1("drop rates of an item", "/drop-rates/12921");
v1("drop rates of an unknown item", "/drop-rates/1");
v1("drop rates invalid item", "/drop-rates/abc");
v1("openapi", "/openapi.json");
v1("docs", "/docs");
v1("unknown path", "/nope");
v1("unknown path under accounts", "/accounts/alice/nope");
record(
  "v1/activities",
  get("/v1/accounts/alice/activities?limit=2"),
  ({ nextCursor }) =>
    get(`/v1/accounts/alice/activities?limit=2&cursor=${nextCursor}`),
);
const DROP_RATE = "/v1/drop-rates/12921";
record("v1/preflight", preflight(DROP_RATE, OTHER_SITE));
record("v1/from another site", get(DROP_RATE, OTHER_SITE));
record("v1/rate limited", hitRateLimit, get(DROP_RATE));
record("v1/api key", get(DROP_RATE, { "x-api-key": "standard-key" }));
record(
  "v1/api key of a partner",
  get(DROP_RATE, { "x-api-key": "partner-key" }),
);
record("v1/api key inactive", get(DROP_RATE, { "x-api-key": "old-key" }));

/* ---------- the net itself ---------- */

test("every route has a recording that isn't an error", () => {
  expect(routes.filter((route) => !answered.has(route))).toEqual([]);
});

test("no answer contains an account id", () => {
  expect(leaks).toEqual([]);
});

test("no recording is left over from a request that is gone", () => {
  const recorded = existsSync(RECORDED)
    ? readdirSync(RECORDED, { recursive: true, encoding: "utf8" })
    : [];
  expect(
    recorded.filter((name) => name.endsWith(".txt") && !files.includes(name)),
  ).toEqual([]);
});
