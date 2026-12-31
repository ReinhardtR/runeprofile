import { DateTime, Effect, Schema } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import { SqlClient, SqlSchema } from "effect/sql";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { insert } from "@runeprofile/database/testing";

/** As in apps/api-next/src/testing/local/players.ts. */
const idOf = (username: string) =>
  username.toLowerCase().replaceAll(" ", "-").padEnd(28, "0");

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;

const EXAMPLE = idOf("Example");
const IRON = idOf("Ex Iron");
const OLD = idOf("Ex Old");
const ULTIMATE = idOf("Ex Ultimate");

const LOGO = `${uuid(1)}.png`;

const activity = (
  n: number,
  accountId: string,
  type: string,
  data: object,
  createdAt = "2026-06-01 12:00:00",
) => ({ id: uuid(n), accountId, type, data, createdAt });

const rows = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const now = yield* DateTime.now;
  const daysAgo = (days: number) =>
    DateTime.formatIso(DateTime.subtract(now, { days }));
  yield* insert("bans", [
    {
      accountId: idOf("Ex Banned"),
      username: "Ex Banned",
      reason: "private_server",
      isAutomatic: true,
    },
    {
      accountId: idOf("Ex Casual"),
      username: "Ex Casual",
      reason: "abuse",
      note: "Told twice",
    },
  ]);
  yield* sql`
    update accounts set
      username = '~hidden', clan_name = null, clan_rank = null,
      clan_icon = null, clan_title = null, group_name = null
    where id = ${idOf("Ex Casual")}
  `;
  yield* insert("refused_profiles", [
    {
      accountId: idOf("Ex Refused"),
      username: "Ex Refused",
      sign: "skills_set_to_99",
      days: 3,
      isOnHiscores: true,
    },
    {
      accountId: idOf("Ex Allowed"),
      username: "Ex Allowed",
      sign: "skills_set_to_99",
      isAllowed: true,
    },
  ]);

  yield* sql`
    update accounts set pending_username = 'Ex Old' where id = ${IRON}
  `;
  yield* sql`
    update accounts set pending_username = 'Ex Free'
    where id = ${idOf("Ex Ultimate")}
  `;
  yield* sql`
    update accounts set pending_username = 'Ex New'
    where id = ${idOf("Ex Maxed")}
  `;

  yield* insert("supporters", {
    accountId: idOf("Ex Ultimate"),
    isClanEditor: true,
  });
  yield* insert("clan_pages", [
    {
      accountId: idOf("Ex Ultimate"),
      clanName: "The Pax",
      logo: LOGO,
      links: { discord: "https://discord.gg/example2" },
    },
    {
      accountId: OLD,
      clanName: "Example Clan",
      status: "blocked",
      links: { website: "https://example.com" },
    },
  ]);

  yield* insert("api_keys", [
    { id: uuid(1), keyHash: "a", name: "Example app" },
    { id: uuid(2), keyHash: "b", name: "A partner", tier: "partner" },
    { id: uuid(3), keyHash: "c", name: "An old app", active: false },
  ]);

  const drop = { itemId: 20997, value: 1_000_000_000 };
  yield* insert("activities", [
    activity(1, EXAMPLE, "valuable_drop", drop),
    activity(2, EXAMPLE, "valuable_drop", drop, "2026-06-01 12:00:05"),
    activity(3, IRON, "level_up", { name: "Attack", level: 99 }),
    activity(4, IRON, "level_up", { level: 99, name: "Attack" }),
    activity(5, EXAMPLE, "quest_state_changed", { questId: 1 }),
    activity(
      6,
      ULTIMATE,
      "level_up",
      { name: "Fishing", level: 82 },
      daysAgo(2),
    ),
    activity(
      7,
      ULTIMATE,
      "level_up",
      { name: "Fishing", level: 82 },
      daysAgo(1),
    ),
    activity(8, IRON, "new_item_obtained", { itemId: 11920 }, daysAgo(4)),
    activity(9, IRON, "new_item_obtained", { itemId: 11920 }, daysAgo(3)),
    activity(10, IRON, "new_item_obtained", { itemId: 11920 }, daysAgo(3)),
  ]);

  yield* insert("discord_watches", [
    { id: uuid(1), channelId: "1001", targetType: "player", targetId: EXAMPLE },
    { id: uuid(2), channelId: "1002", targetType: "clan", targetId: "the pax" },
  ]);
});

const readAsset = (path: string) =>
  Effect.promise(() =>
    readFile(join(import.meta.dirname, "../../site/src/assets", path)),
  );

/** What the admin needs besides the players that the API makes up. */
export const makeUp = Effect.fn("makeUp")(function* (admin: string) {
  yield* rows;
  const sql = yield* SqlClient.SqlClient;
  const firstItems = SqlSchema.findAll({
    Request: Schema.String,
    Result: Schema.Struct({ itemId: Schema.Finite, quantity: Schema.Finite }),
    execute: (accountId) => sql`
      select ids[n] as item_id, quantities[n] as quantity
      from player_items, generate_series(1, 3) as n
      where account_id = ${accountId}
    `,
  });
  const client = (yield* HttpClient.HttpClient).pipe(
    HttpClient.mapRequest(HttpClientRequest.prependUrl(admin)),
    HttpClient.filterStatusOk,
  );
  const discrepancies = [
    ["Example", "2026-12-30T12:00:00.000Z"],
    ["Ex Iron", "2025-10-20T12:00:00.000Z"],
  ] as const;
  for (const [username, detectedAt] of discrepancies) {
    const accountId = idOf(username);
    const items = yield* firstItems(accountId);
    yield* HttpClientRequest.put(
      `/local/kv/item-discrepancy:${accountId}`,
    ).pipe(
      HttpClientRequest.bodyJsonUnsafe({
        accountId,
        username,
        items: items.map(({ itemId, quantity }, i) => ({
          itemId,
          realQuantity: i < 2 ? 0 : quantity + 1,
          storedQuantity: quantity,
        })),
        detectedAt,
        inputItemCount: 400,
        storedItemCount: 401,
      }),
      client.execute,
    );
  }
  const model = yield* readAsset("default-player-model.glb");
  for (const [key, bytes] of [
    ["example", model],
    ["example-pet", model],
    [`clan-images/${LOGO}`, yield* readAsset("misc/logo.png")],
    ["ex iron", new TextEncoder().encode("ply\nformat ascii 1.0\n")],
  ] as const) {
    yield* HttpClientRequest.put(
      `/local/bucket/${encodeURIComponent(key)}`,
    ).pipe(
      HttpClientRequest.bodyUint8Array(new Uint8Array(bytes)),
      client.execute,
    );
  }
});
