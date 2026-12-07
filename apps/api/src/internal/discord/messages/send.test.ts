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
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      posted.push(url.match(/channels\/([^/]+)\/messages/)?.[1] ?? url);
      return new Response(JSON.stringify({ id: "m1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const send = (
  activities: ActivityEvent[],
  extra: { onlyChannelId?: string; ignoreFilters?: boolean } = {},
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
});
