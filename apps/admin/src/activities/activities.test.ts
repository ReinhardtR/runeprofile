import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";

import { insert } from "@runeprofile/database/testing";
import type { Activity } from "@runeprofile/domain/activity";

import { changesOf } from "../testing/changes.ts";
import { accountIdOf, insertAccount, uuid } from "../testing/rows.ts";
import { type Worker, withWorker } from "../testing/worker.ts";

const [ALICE, BOB] = [accountIdOf("Alice"), accountIdOf("Bob")];

type Client = Worker["Service"]["client"];

const attack: Activity = {
  type: "level_up",
  data: { name: "Attack", level: 99 },
};

/** In the feed of The Pax too. */
const insertActivity = Effect.fnUntraced(function* (
  n: number,
  accountId = ALICE,
) {
  const createdAt = `2026-01-${String(n).padStart(2, "0")}T12:00:00.123456`;
  yield* insert("activities", {
    id: uuid(n),
    accountId,
    type: attack.type,
    data: attack.data,
    createdAt,
  });
  yield* insert("clan_activities", {
    activityId: uuid(n),
    clanName: "the pax",
    activityType: attack.type,
    createdAt,
  });
});

const insertPlayers = Effect.gen(function* () {
  yield* insertAccount("Alice");
  yield* insertAccount("Bob");
});

const createdAt = "2026-02-01 10:11:12";

describe("the activities of a player", () => {
  it.live("come 20 at a time, newest first, with how many there are", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        yield* insert(
          "activities",
          Array.from({ length: 30 }, (_, n) => ({
            id: uuid(n),
            accountId: ALICE,
            type: n < 25 ? "level_up" : "maxed",
            data: {},
            createdAt: `2026-01-01 00:00:${String(n).padStart(2, "0")}`,
          })),
        );
        const list = (page: number, type: string | null = null) =>
          client.activities.list({ payload: { accountId: ALICE, page, type } });
        const { activities, counts } = yield* list(1);
        assert.strictEqual(activities.length, 20);
        assert.strictEqual(activities[0]?.id, uuid(29));
        const both = [
          { type: "level_up", count: 25 },
          { type: "maxed", count: 5 },
        ];
        assert.deepStrictEqual(counts, both);
        const second = yield* list(2);
        assert.strictEqual(second.activities.length, 10);
        assert.strictEqual(second.activities[9]?.id, uuid(0));

        const maxed = yield* list(1, "maxed");
        assert.deepStrictEqual(
          maxed.activities.map(({ id }) => id),
          [29, 28, 27, 26, 25].map(uuid),
        );
        assert.deepStrictEqual(maxed.counts, both);
      }),
    ),
  );
});

describe("adding an activity", () => {
  const add = (client: Client, accountId = ALICE) =>
    client.activities.create({
      payload: { accountId, id: uuid(9), activity: attack, createdAt },
    });

  it.live("adds it to the feed of their clan too", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        yield* insertActivity(1, BOB);
        const { changes } = yield* changesOf(add(client));
        assert.deepStrictEqual(changes, {
          activities: {
            went: [],
            came: [
              {
                id: uuid(9),
                account_id: ALICE,
                type: "level_up",
                data: attack.data,
                created_at: "2026-02-01T10:11:12",
              },
            ],
          },
          clan_activities: {
            went: [],
            came: [
              {
                activity_id: uuid(9),
                clan_name: "the pax",
                activity_type: "level_up",
                created_at: "2026-02-01T10:11:12",
              },
            ],
          },
        });
      }),
    ),
  );

  it.live("adds it once for a double click", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertAccount("Alice", { clanName: "" });
        yield* add(client);
        const { changes, result } = yield* changesOf(Effect.flip(add(client)));
        assert.include(result.message, "added already");
        assert.deepStrictEqual(changes, {});
        const nobody = yield* Effect.flip(add(client, accountIdOf("nobody")));
        assert.strictEqual(nobody._tag, "AccountNotFound");
      }),
    ),
  );
});

describe("changing an activity", () => {
  const maxed: Activity = { type: "maxed", data: {} };

  it.live("changes it in the feed of their clan too", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        yield* insertActivity(1);
        yield* insertActivity(2);
        const { changes } = yield* changesOf(
          client.activities.update({
            payload: {
              accountId: ALICE,
              id: uuid(1),
              activity: maxed,
              createdAt,
            },
          }),
        );
        const { activities, clan_activities, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(activities?.came, [
          {
            ...activities?.went[0],
            type: "maxed",
            data: {},
            created_at: "2026-02-01T10:11:12",
          },
        ]);
        assert.deepStrictEqual(clan_activities?.came, [
          {
            ...clan_activities?.went[0],
            activity_type: "maxed",
            created_at: "2026-02-01T10:11:12",
          },
        ]);
      }),
    ),
  );

  it.live("leaves those of someone else alone", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        yield* insertActivity(1, BOB);
        const { changes, result } = yield* changesOf(
          Effect.flip(
            client.activities.update({
              payload: {
                accountId: ALICE,
                id: uuid(1),
                activity: maxed,
                createdAt,
              },
            }),
          ),
        );
        assert.strictEqual(result._tag, "NotDone");
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );
});

describe("deleting activities", () => {
  const remove = (client: Client, ...ids: [number, ...Array<number>]) =>
    client.activities.remove({
      payload: {
        accountId: ALICE,
        activityIds: [uuid(ids[0]), ...ids.slice(1).map(uuid)],
      },
    });

  it.live("takes the chosen ones, out of the feed too", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        for (const n of [1, 2, 3]) yield* insertActivity(n);
        yield* insertActivity(4, BOB);
        const { changes } = yield* changesOf(remove(client, 1, 2));
        assert.deepStrictEqual(Object.keys(changes).toSorted(), [
          "activities",
          "clan_activities",
        ]);
        assert.sameMembers(
          changes["activities"]?.went.map(({ id }) => id) ?? [],
          [uuid(1), uuid(2)],
        );
        assert.sameMembers(
          changes["clan_activities"]?.went.map((row) => row["activity_id"]) ??
            [],
          [uuid(1), uuid(2)],
        );
      }),
    ),
  );

  it.live("takes none when one is of someone else, or gone", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        yield* insertActivity(1);
        yield* insertActivity(4, BOB);
        const { changes } = yield* changesOf(
          Effect.all([
            Effect.flip(remove(client, 1, 4)),
            Effect.flip(remove(client, 1, 5)),
          ]),
        );
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );
});

describe("posting to Discord again", () => {
  const watch = (channelId: string, targetId: string) =>
    insert("discord_watches", {
      id: `${channelId} ${targetId}`,
      channelId,
      targetType: "player",
      targetId,
    });

  const resend = (client: Client, channelId = "1") =>
    client.activities.resend({
      payload: {
        accountId: ALICE,
        activityIds: [uuid(1), uuid(4)],
        channelId,
        ignoreFilters: false,
      },
    });

  it.live("goes to a channel that watches them, with only their own", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        outside.answer = () => Response.json({ name: "drops", guild_id: "9" });
        yield* insertPlayers;
        yield* insertActivity(1);
        yield* insertActivity(4, BOB);
        yield* watch("1", ALICE);
        yield* watch("2", BOB);
        const channels = yield* client.activities.listChannels({
          payload: { accountId: ALICE },
        });
        assert.deepStrictEqual(
          channels.map(({ channelId }) => channelId),
          ["1"],
        );

        outside.requests.length = 0;
        const { changes, result } = yield* changesOf(resend(client));
        assert.deepStrictEqual(changes, {});
        assert.deepStrictEqual(result, {
          channels: [{ channelId: "1", activityCount: 1, messagesSent: 1 }],
          activitiesNotFound: 1,
        });
        assert.deepStrictEqual(
          outside.requests.map(({ url }) => new URL(url).pathname),
          ["/api/v10/channels/1/messages"],
        );

        outside.requests.length = 0;
        const other = yield* resend(client, "2");
        assert.strictEqual(other.skipped, "no_watching_channels");
        assert.deepStrictEqual(outside.requests, []);
      }),
    ),
  );

  it.live("says what went wrong, and doesn't try again by itself", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        yield* insertActivity(1);
        yield* watch("1", ALICE);
        outside.answer = () =>
          Response.json({ code: 50001, message: "No" }, { status: 403 });
        const refused = yield* resend(client);
        assert.isString(refused.channels[0]?.error);
        assert.strictEqual(outside.requests.length, 1);

        // Posted, but we never heard of it.
        outside.answer = () => Response.json({});
        outside.losesAnswers = true;
        const lost = yield* Effect.flip(resend(client));
        assert.deepInclude(lost, {
          _tag: "MaybeDone",
          message: "Network connection lost.",
        });
        assert.strictEqual(outside.requests.length, 2);
      }),
    ),
  );

  it.live("posts twice when two tabs ask for it", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        yield* insertPlayers;
        yield* insertActivity(1);
        yield* watch("1", ALICE);
        outside.answer = () => Response.json({});
        yield* Effect.all([resend(client), resend(client)], {
          concurrency: "unbounded",
        });
        assert.strictEqual(outside.requests.length, 2);
      }),
    ),
  );
});
