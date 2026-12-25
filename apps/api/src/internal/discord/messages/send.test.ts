import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  Database,
  discordChannelSettings,
  discordWatches,
} from "@runeprofile/db";
import { type ActivityEvent, ActivityEventType } from "@runeprofile/runescape";

import { sendActivityMessages } from "~/internal/discord/messages/send";

// Real cards need workerd's wasm; what matters here is what is done with them.
const render = vi.hoisted(() => vi.fn());
vi.mock("~/internal/discord/cards/activity-cards", () => ({
  renderAvatarDataUri: async () => "data:image/png;base64,",
  renderActivityCardPng: render,
  activityAltText: () => "alt",
}));

// In-memory Postgres with just the tables the send path reads.
const client = new PGlite();
const db = pgliteDrizzle(client, {
  casing: "snake_case",
  schema: { discordWatches, discordChannelSettings },
}) as unknown as Database;

const bucket = {} as R2Bucket;
const ACCOUNT_ID = "a".repeat(28);

const levelUp = (level: number): ActivityEvent => ({
  type: ActivityEventType.LEVEL_UP,
  data: { name: "Attack", level },
});

/** Channels Discord was asked to post to, in order. */
let posted: string[];
/** What each of those posts held: "card" or "embed" per activity. */
let contents: ("card" | "embed")[][];
let respond: (channelId: string, hasCards: boolean) => Response;
let kvStore: Map<string, string>;
const kv = {
  get: async (key: string) => kvStore.get(key) ?? null,
  put: async (key: string, value: string) => void kvStore.set(key, value),
} as unknown as KVNamespace;

const refuse = (status: number, code: number) =>
  new Response(JSON.stringify({ code, message: "refused" }), { status });

beforeEach(async () => {
  await client.exec(`
    DROP TABLE IF EXISTS discord_watches;
    DROP TABLE IF EXISTS discord_channel_settings;
    CREATE TABLE discord_watches (
      id text PRIMARY KEY NOT NULL,
      channel_id text NOT NULL,
      target_type text NOT NULL,
      target_id text NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    );
    CREATE TABLE discord_channel_settings (
      channel_id text PRIMARY KEY NOT NULL,
      settings jsonb NOT NULL,
      updated_at timestamp DEFAULT now() NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.insert(discordWatches).values([
    {
      id: "w1",
      channelId: "c-player",
      targetType: "player",
      targetId: ACCOUNT_ID,
    },
    {
      id: "w2",
      channelId: "c-clan",
      targetType: "clan",
      targetId: "Some Clan",
    },
    {
      id: "w3",
      channelId: "c-other",
      targetType: "player",
      targetId: "b".repeat(28),
    },
  ]);

  posted = [];
  contents = [];
  kvStore = new Map();
  respond = () => new Response(JSON.stringify({ id: "m1" }));
  render.mockReset().mockImplementation(async () => new Uint8Array([1]));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const channelId = url.match(/channels\/([^/]+)\/messages/)?.[1] ?? url;
      const body =
        init.body instanceof FormData
          ? init.body.get("payload_json")
          : init.body;
      const { embeds } = JSON.parse(String(body)) as {
        embeds: { image?: { url: string } }[];
      };
      const content = embeds.map((embed) =>
        embed.image?.url.startsWith("attachment://") ? "card" : "embed",
      );
      posted.push(channelId);
      contents.push(content);
      return respond(channelId, content.includes("card"));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const send = (
  activities: ActivityEvent[],
  extra: {
    onlyChannelId?: string;
    ignoreFilters?: boolean;
    kv?: KVNamespace;
  } = {},
) =>
  sendActivityMessages({
    db,
    discordToken: "token",
    discordApplicationId: "app",
    activities,
    accountId: ACCOUNT_ID,
    rsn: "Zezima",
    clanName: "some clan",
    bucket,
    ...extra,
  });

describe("sendActivityMessages", () => {
  test("posts to every channel watching the player or their clan", async () => {
    const result = await send([levelUp(99)]);

    expect(posted.sort()).toEqual(["c-clan", "c-player"]);
    expect(result.channels).toHaveLength(2);
    expect(result.channels.every((c) => c.messagesSent === 1)).toBe(true);
  });

  test("onlyChannelId posts to that channel alone", async () => {
    const result = await send([levelUp(99)], { onlyChannelId: "c-clan" });

    expect(posted).toEqual(["c-clan"]);
    expect(result.channels).toEqual([
      { channelId: "c-clan", activityCount: 1, messagesSent: 1 },
    ]);
  });

  test("onlyChannelId refuses a channel that does not watch the player", async () => {
    const result = await send([levelUp(99)], { onlyChannelId: "c-other" });

    expect(posted).toEqual([]);
    expect(result).toEqual({ channels: [], skipped: "no_watching_channels" });
  });

  test("channel filters apply unless ignoreFilters is set", async () => {
    // The default filters hide level ups below 50.
    const filtered = await send([levelUp(10)], { onlyChannelId: "c-player" });
    expect(posted).toEqual([]);
    expect(filtered.channels).toEqual([
      { channelId: "c-player", activityCount: 0, messagesSent: 0 },
    ]);

    const forced = await send([levelUp(10)], {
      onlyChannelId: "c-player",
      ignoreFilters: true,
    });
    expect(posted).toEqual(["c-player"]);
    expect(forced.channels[0]).toMatchObject({
      activityCount: 1,
      messagesSent: 1,
    });
  });

  test("reports why Discord refused a post", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ code: 50013, message: "Missing Permissions" }),
            { status: 403, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    const result = await send([levelUp(99)], { onlyChannelId: "c-player" });

    expect(result.channels[0]?.messagesSent).toBe(0);
    expect(result.channels[0]?.error).toContain("Missing Permissions");
  });

  const levelUps = (count: number) =>
    Array.from({ length: count }, () => levelUp(99));
  const toPlayer = { onlyChannelId: "c-player" };

  test("posts cards ten to a message, drawing each once for all channels", async () => {
    await send(levelUps(12));

    expect(contents.map((content) => content.length).sort()).toEqual([
      10, 10, 2, 2,
    ]);
    expect(contents.flat().every((kind) => kind === "card")).toBe(true);
    expect(render).toHaveBeenCalledTimes(12);
  });

  test("an embed takes the place of a card that cannot be drawn", async () => {
    render.mockRejectedValueOnce(new Error("bad model"));
    await send(levelUps(3), toPlayer);

    expect(contents).toEqual([["embed", "card", "card"]]);
  });

  test("falls back to embeds where images are refused, and remembers", async () => {
    respond = (_, hasCards) =>
      hasCards ? refuse(403, 50013) : new Response("{}");

    const result = await send(levelUps(12), { ...toPlayer, kv });
    expect(result.channels[0]).toMatchObject({ messagesSent: 2 });
    expect(result.channels[0]?.error).toBeUndefined();
    // One refused message of cards, then embeds for the whole batch.
    expect(contents.map((content) => content[0])).toEqual([
      "card",
      "embed",
      "embed",
    ]);

    render.mockClear();
    await send(levelUps(1), { ...toPlayer, kv });
    expect(contents.at(-1)).toEqual(["embed"]);
    expect(render).not.toHaveBeenCalled();
  });

  test("leaves a channel that just refused the bot alone", async () => {
    respond = () => refuse(403, 50001);
    await send(levelUps(1), { ...toPlayer, kv });
    expect(posted).toEqual(["c-player"]);

    render.mockClear();
    await send(levelUps(1), { ...toPlayer, kv });
    expect(posted).toEqual(["c-player"]);
    expect(render).not.toHaveBeenCalled();

    // The admin resend passes no kv, and always tries.
    await send(levelUps(1), toPlayer);
    expect(posted).toEqual(["c-player", "c-player"]);
  });

  test("a Discord outage does not mark the channel", async () => {
    respond = () => refuse(502, 0);
    await send(levelUps(1), { ...toPlayer, kv });

    expect(kvStore.size).toBe(0);
  });

  test("what is not drawn within the time budget goes out as embeds", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    render.mockImplementation(async () => {
      vi.advanceTimersByTime(1000);
      return new Uint8Array();
    });
    try {
      await send(levelUps(50), toPlayer);
    } finally {
      vi.useRealTimers();
    }

    expect(contents.flat()).toEqual([
      ...Array(15).fill("card"),
      ...Array(35).fill("embed"),
    ]);
  });

  test("a backlog is not posted at all", async () => {
    await send(levelUps(51), toPlayer);
    expect(posted).toEqual([]);
  });

  test("only activities the channel shows count towards that limit", async () => {
    const hidden = Array.from({ length: 60 }, () => levelUp(10));
    await send([...hidden, levelUp(99)], toPlayer);

    expect(contents).toEqual([["card"]]);
  });
});
