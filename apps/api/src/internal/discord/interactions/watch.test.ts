import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { discordChannelSettings } from "@runeprofile/db";
import {
  ActivityEventType,
  PASS_EVERYTHING_FILTERS,
} from "@runeprofile/runescape";

import { factory } from "~/internal/discord/factory";
import { command_watch } from "~/internal/discord/interactions/watch";

// In-memory Postgres with just the table the settings live in.
const client = new PGlite();
const db = pgliteDrizzle(client, {
  casing: "snake_case",
  schema: { discordChannelSettings },
});
vi.mock("@runeprofile/db", async (original) => ({
  ...(await original<object>()),
  drizzle: () => db,
}));

const discord = factory.discord().loader([command_watch]);

const SUB_COMMAND = 1;
const SUB_COMMAND_GROUP = 2;
const STRING = 3;

const toHex = (bytes: ArrayBuffer) => Buffer.from(bytes).toString("hex");

/** Sends a signed slash command, as Discord does, and returns the reply. */
async function watch(option: object): Promise<string> {
  const keys = (await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const body = JSON.stringify({
    type: 2,
    channel: { id: "c1" },
    data: { type: 1, name: "watch", options: [option] },
  });
  const signature = await crypto.subtle.sign(
    "Ed25519",
    keys.privateKey,
    new TextEncoder().encode(`0${body}`),
  );
  const publicKey = (await crypto.subtle.exportKey(
    "raw",
    keys.publicKey,
  )) as ArrayBuffer;

  const response = await discord.fetch(
    new Request("https://api.test/", {
      method: "POST",
      body,
      headers: {
        "x-signature-ed25519": toHex(signature),
        "x-signature-timestamp": "0",
      },
    }),
    {
      DISCORD_PUBLIC_KEY: toHex(publicKey),
      DISCORD_APPLICATION_ID: "app",
      DISCORD_TOKEN: "token",
    } as unknown as Env,
  );
  const reply = (await response.json()) as { data: { content: string } };
  return reply.data.content;
}

const setFormat = (value: string) =>
  watch({
    type: SUB_COMMAND,
    name: "format",
    options: [{ type: STRING, name: "format", value }],
  });

const filter = (name: string, options: object[] = []) =>
  watch({
    type: SUB_COMMAND_GROUP,
    name: "filter",
    options: [{ type: SUB_COMMAND, name, options }],
  });

const savedSettings = async () =>
  (await db.select().from(discordChannelSettings))[0]?.settings;

beforeEach(async () => {
  await client.exec(`
    DROP TABLE IF EXISTS discord_channel_settings;
    CREATE TABLE discord_channel_settings (
      channel_id text PRIMARY KEY NOT NULL,
      settings jsonb NOT NULL,
      updated_at timestamp DEFAULT now() NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    );
  `);
});

const blockMaxed = () =>
  filter("block", [
    { type: STRING, name: "activity", value: ActivityEventType.MAXED },
  ]);

describe("/watch format", () => {
  test("switches a channel to embeds and back, keeping its filters", async () => {
    await blockMaxed();
    const { filters } = (await savedSettings())!;
    expect(filters?.types).toEqual([ActivityEventType.MAXED]);

    expect(await setFormat("embeds")).toContain("now sent as embeds");
    expect(await savedSettings()).toEqual({
      version: 2,
      filters,
      format: "embeds",
    });

    expect(await setFormat("cards")).toContain("now sent as image cards");
    expect(await savedSettings()).toEqual({ version: 2, filters });
  });

  test("stays whatever happens to the filters", async () => {
    await setFormat("embeds");

    await filter("clear");
    expect(await savedSettings()).toEqual({
      version: 2,
      filters: PASS_EVERYTHING_FILTERS,
      format: "embeds",
    });

    await blockMaxed();
    expect(await savedSettings()).toMatchObject({ format: "embeds" });

    await filter("reset");
    expect(await savedSettings()).toEqual({ version: 2, format: "embeds" });
  });

  test("leaves a channel on the default filters", async () => {
    await setFormat("embeds");
    // Not stored, so the channel follows the defaults when those change.
    expect(await savedSettings()).toEqual({ version: 2, format: "embeds" });
    expect(await filter("list")).toContain("uses the default filters");

    await setFormat("cards");
    expect(await savedSettings()).toBeUndefined();
  });
});

test("/watch filter reset forgets a channel that only had filters", async () => {
  await filter("clear");
  expect(await savedSettings()).toBeDefined();
  expect(await filter("list")).not.toContain("uses the default filters");

  await filter("reset");
  expect(await savedSettings()).toBeUndefined();
  expect(await filter("list")).toContain("uses the default filters");
});
