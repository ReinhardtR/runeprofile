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
const ULTIMATE = idOf("Ex Ultimate");
const MAXED = idOf("Ex Maxed");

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
    where id = ${MAXED}
  `;

  // Two who say that they own a clan: one has a page that waits for us.
  yield* sql`
    update accounts set
      clan_name = 'Example Clan', clan_rank = 126, clan_title = 'Owner',
      created_at = now() - interval '90 days', updated_at = now()
    where id in (${ULTIMATE}, ${idOf("Ex Old")})
  `;
  yield* sql`
    insert into clans (name, owner_id, claimed_at, blocked_at) values
      ('Example Clan', ${idOf("Ex Old")}, now() - interval '20 days', null),
      ('Ex Blocked', null, null, now() - interval '3 days')
  `;
  yield* sql`
    update accounts set
      clan_name = 'Example Clan', clan_rank = 1, clan_title = 'Member',
      created_at = now() - interval '90 days', updated_at = now()
    where username like 'Ex Group %'
  `;
  yield* sql`
    insert into clan_reports (account_id, clan_name, owner_name, reported_at)
    select
      id, clan_name,
      case username when 'Ex Group Six' then 'Ex Old' else 'Ex Ultimate' end,
      now()
    from accounts where username like 'Ex Group %'
  `;
  yield* sql`
    insert into clan_staff (account_id, clan_id)
    select ${idOf("Ex Group One")}, id from clans where name = 'Example Clan'
  `;
  yield* sql`
    insert into clan_claims (account_id, clan_id, status, created_at)
    select ${ULTIMATE}, id, 'pending', now() - interval '1 hour'
    from clans where name = 'Example Clan'
    union all
    select ${IRON}, id, 'denied', now() - interval '9 days'
    from clans where name = 'The Pax'
  `;
  yield* sql`
    insert into supporters (account_id, has_free_clan_perks)
    values (${idOf("Ex Old")}, true)
    on conflict (account_id) do update set has_free_clan_perks = true
  `;
  const links = JSON.stringify({ discord: "https://discord.gg/example2" });
  yield* sql`
    insert into clan_sponsors (clan_id, sponsor_id)
    select id, ${idOf("Ex Old")} from clans where name = 'Example Clan'
  `;
  // The first one of a clan, and a change next to a page that shows.
  yield* sql`
    insert into clan_looks (clan_id, logo, links)
    select id, ${LOGO}, ${links}::jsonb
    from clans where name in ('Example Clan', 'The Pax')
  `;

  // A clan with another name in the game, that another clan here has.
  yield* sql`
    update accounts set
      clan_name = 'Ex Ash Anvil', clan_rank = 126, clan_title = 'Owner',
      created_at = now() - interval '90 days', updated_at = now()
    where id = ${MAXED}
  `;
  yield* sql`
    insert into clan_reports
      (account_id, clan_name, owner_name, joined_on, reported_at)
    select ${MAXED}, name, 'Ex Maxed', current_date - 300, now() - ago
    from (
      values
        ('Ex Ash Mine', interval '20 days'),
        ('Ex Ash Anvil', interval '2 hours')
    ) as clan (name, ago)
    on conflict (account_id, clan_name) do nothing
  `;
  yield* sql`
    insert into clans (name, owner_id, claimed_at)
    values ('Ex Ash Mine', ${MAXED}, now() - interval '60 days')
  `;
  yield* sql`
    insert into clan_claims (account_id, clan_id, created_at)
    select ${MAXED}, id, now() - interval '2 hours'
    from clans where name = 'Ex Ash Anvil'
  `;

  // One that went by itself, and two that lost their name.
  yield* sql`
    insert into clans (name, owner_id, claimed_at, given_by)
    select clan_name, id, now() - interval '2 days', 'time'
    from accounts where clan_name = 'Ex Ash Boat' and clan_rank = 126
  `;
  yield* sql`
    insert into clans (name, owner_id, claimed_at, name_lost_at) values
      (
        'Ex Lost', ${idOf("Ex Five One")},
        now() - interval '90 days', now() - interval '5 days'
      ),
      ('Ex Ash Anvil', null, null, now() - interval '30 days')
  `;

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
