import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option, Redacted } from "effect";
import { TestClock } from "effect/testing";
import { vi } from "vitest";

import { Postgres, insert } from "@runeprofile/database/testing";
import { accountTypeOf } from "@runeprofile/domain/account";
import type { Activity } from "@runeprofile/domain/activity";

import { Kv } from "../platform/kv.ts";
import { asRequest, memoryKv } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { ActivityMessages, type PlayerNews } from "./activity-messages.ts";
import { Cards } from "./cards.ts";
import type { CardDetails } from "./cards/card-layout.ts";
import { DiscordBot } from "./discord-bot.ts";
import {
  type Contents,
  DiscordMessages,
  DiscordRefusal,
} from "./discord-messages.ts";

const levelUp = (level = 99): Activity => ({
  type: "level_up",
  data: { name: "Attack", level },
});
const levelUps = (count: number, level?: number) =>
  Array.from({ length: count }, () => levelUp(level));

type Answer = Effect.Effect<void, DiscordRefusal>;
const accept: Answer = Effect.void;
const refuse = (status: number, code: number | null): Answer =>
  Effect.fail(new DiscordRefusal({ status, code, body: "refused" }));
const refuseImages = refuse(403, 50013);

const hasCards = (contents: Contents) =>
  contents.some((content) => "png" in content);

interface World {
  /** What Discord says to a message. */
  answer: (channel: string, contents: Contents) => Answer;
  draw: (card: CardDetails) => Effect.Effect<void>;
}

/** Two channels hear of Alice, and one of them through her clan. */
const withWatchers = <A, E>(
  test: (
    world: World & {
      readonly posted: Array<{ channel: string; contents: Contents }>;
      readonly drawn: Array<CardDetails>;
      readonly send: (
        activities: ReadonlyArray<Activity>,
        news?: Partial<PlayerNews>,
      ) => Effect.Effect<void>;
      /** What they did before, to one channel. */
      readonly sendAgain: (
        activities: ReadonlyArray<Activity>,
        channel: string,
        options?: { readonly ignoreFilters: boolean },
      ) => Effect.Effect<object | null>;
      /** What each message had, as in ["card", "embed"]. */
      readonly looks: () => ReadonlyArray<ReadonlyArray<string>>;
    },
  ) => Effect.Effect<A, E, Effect.Services<ReturnType<typeof insert>>>,
  { namespace } = memoryKv(),
) =>
  Effect.gen(function* () {
    const world: World = { answer: () => accept, draw: () => Effect.void };
    const posted: Array<{ channel: string; contents: Contents }> = [];
    const drawn: Array<CardDetails> = [];

    const layer = ActivityMessages.layer.pipe(
      Layer.provide([
        Kv.layer(namespace),
        Layer.succeed(DiscordBot, {
          applicationId: "a-bot",
          publicKey: "",
          token: Redacted.make(""),
        }),
        Layer.succeed(DiscordMessages, {
          post: (channel, contents) =>
            Effect.suspend(() => {
              posted.push({ channel, contents });
              return world.answer(channel, contents);
            }),
        }),
        Layer.succeed(Cards, {
          portraitOf: (username) => Effect.succeed(`portrait of ${username}`),
          draw: (card) =>
            Effect.suspend(() => {
              drawn.push(card);
              return Effect.as(world.draw(card), {
                png: Uint8Array.of(1),
                alt: "",
              });
            }),
        }),
      ]),
    );
    const activityMessages = yield* Effect.provide(ActivityMessages, layer);

    yield* insertMember("Alice");
    yield* insert("discord_watches", [
      watch("player-channel", "player", accountIdOf("Alice")),
      watch("other-channel", "player", accountIdOf("Bob")),
    ]);

    const alice = {
      accountId: accountIdOf("Alice"),
      username: "Alice",
      accountType: accountTypeOf(1),
      clanName: "The Pax",
    };
    return yield* test(
      Object.assign(world, {
        posted,
        drawn,
        send: (
          activities: ReadonlyArray<Activity>,
          news: Partial<PlayerNews> = {},
        ) =>
          Effect.asVoid(
            asRequest(activityMessages.post({ ...alice, activities, ...news })),
          ),
        sendAgain: (
          activities: ReadonlyArray<Activity>,
          channel: string,
          { ignoreFilters } = { ignoreFilters: false },
        ) =>
          Effect.map(
            asRequest(
              activityMessages.postAgain(
                { ...alice, activities },
                { channel, ignoreFilters },
              ),
            ),
            ({ answer }) => Option.getOrNull(answer),
          ),
        looks: () =>
          posted
            .splice(0)
            .map(({ contents }) =>
              contents.map((content) => ("png" in content ? "card" : "embed")),
            ),
      }),
    );
  }).pipe(Effect.provide(Postgres.layer));

const watch = (channelId: string, targetType: string, targetId: string) => ({
  id: `${channelId} ${targetId}`,
  channelId,
  targetType,
  targetId,
});
const watchClan = insert(
  "discord_watches",
  watch("clan-channel", "clan", "The Pax"),
);

describe("a channel hears", () => {
  it.effect("of the players and clans it watches", () =>
    withWatchers(({ send, posted }) =>
      Effect.gen(function* () {
        yield* watchClan;
        yield* insert(
          "discord_watches",
          watch("player-channel", "clan", "The Pax"),
        );
        yield* send([levelUp()]);
        assert.deepStrictEqual(
          posted
            .splice(0)
            .map(({ channel }) => channel)
            .toSorted(),
          ["clan-channel", "player-channel"],
        );
        yield* send([levelUp()], { clanName: null });
        assert.deepStrictEqual(
          posted.map(({ channel }) => channel),
          ["player-channel"],
        );
      }),
    ),
  );

  it.effect("nothing when there is nothing it wants", () =>
    withWatchers(({ send, posted, drawn }) =>
      Effect.gen(function* () {
        yield* send([]);
        yield* send([levelUp(10)]);
        yield* send([levelUp()], {
          accountId: accountIdOf("Nobody"),
          clanName: "Other",
        });
        assert.lengthOf(posted, 0);
        assert.lengthOf(drawn, 0);
      }),
    ),
  );

  it.effect("nothing of someone who comes back after months", () =>
    withWatchers(({ send, looks }) =>
      Effect.gen(function* () {
        yield* send(levelUps(51));
        assert.lengthOf(looks(), 0);
        // Only what it wants counts.
        yield* send([...levelUps(60, 10), levelUp()]);
        assert.deepStrictEqual(looks(), [["card"]]);
      }),
    ),
  );
});

it.effect("one channel that breaks leaves the others alone", () =>
  withWatchers((world) =>
    Effect.gen(function* () {
      yield* watchClan;
      world.answer = (channel) =>
        channel === "player-channel" ? Effect.die("A bug") : Effect.yieldNow;
      yield* world.send(levelUps(12));
      assert.lengthOf(
        world.posted.filter(({ channel }) => channel === "clan-channel"),
        2,
      );
    }),
  ),
);

describe("cards", () => {
  it.effect("are drawn once for all channels, ten in a message", () =>
    withWatchers(({ send, posted, drawn }) =>
      Effect.gen(function* () {
        yield* watchClan;
        yield* insert("supporters", {
          accountId: accountIdOf("Alice"),
          isEarlySupporter: true,
        });
        yield* send(levelUps(12));
        assert.deepStrictEqual(
          posted
            .map(({ contents }) => contents.length)
            .toSorted((a, b) => b - a),
          [10, 10, 2, 2],
        );
        assert.isTrue(posted.every(({ contents }) => hasCards(contents)));
        assert.lengthOf(drawn, 12);
        assert.deepInclude(drawn[0], {
          username: "Alice",
          badge: "early-supporter",
          portrait: "portrait of Alice",
        });
      }),
    ),
  );

  it.effect("are drawn one at a time, after the message before them", () =>
    withWatchers((world) =>
      Effect.gen(function* () {
        yield* watchClan;
        let busy = 0;
        let most = 0;
        let drawnBefore = 0;
        world.draw = () =>
          Effect.gen(function* () {
            most = Math.max(most, ++busy);
            yield* Effect.yieldNow;
            busy -= 1;
          });
        world.answer = () =>
          Effect.sync(() => {
            if (world.posted.length === 1) drawnBefore = world.drawn.length;
          });
        yield* world.send(levelUps(12));
        assert.strictEqual(most, 1);
        assert.strictEqual(drawnBefore, 10);
      }),
    ),
  );

  it.effect("that can't be drawn become embeds", () =>
    withWatchers((world) =>
      Effect.gen(function* () {
        world.draw = () =>
          world.drawn.length === 1 ? Effect.die("A bad model") : Effect.void;
        yield* world.send([
          {
            type: "valuable_drop",
            data: { itemId: 20997, value: 1_412_006_319 },
          },
          ...levelUps(2),
        ]);
        assert.nestedPropertyVal(
          world.posted[0]?.contents[0],
          "description",
          "**Twisted bow** (1,412,006,319 gp)",
        );
        assert.deepStrictEqual(world.looks(), [["embed", "card", "card"]]);
      }),
    ),
  );

  it.effect("that take too long become embeds", () =>
    withWatchers((world) =>
      Effect.gen(function* () {
        world.draw = () => TestClock.adjust("1 second");
        yield* world.send(levelUps(50));
        assert.deepStrictEqual(world.looks().flat(), [
          ...Array<string>(10).fill("card"),
          ...Array<string>(40).fill("embed"),
        ]);
      }),
    ),
  );

  it.effect("aren't drawn for a channel that wants embeds", () =>
    withWatchers(({ send, posted, drawn }) =>
      Effect.gen(function* () {
        yield* insert("discord_channel_settings", {
          channelId: "player-channel",
          settings: { version: 2, format: "embeds" },
        });
        yield* send(levelUps(2));
        // Discord shows embeds with the same link as one.
        assert.deepStrictEqual(
          posted.map(({ contents }) =>
            contents.map((content) => "url" in content && content.url),
          ),
          [
            [
              "https://runeprofile.com/Alice?tab=skills",
              "https://runeprofile.com/Alice?tab=skills&n=1",
            ],
          ],
        );
        assert.lengthOf(drawn, 0);
      }),
    ),
  );

  it.effect("become embeds where images are refused", () =>
    withWatchers((world) =>
      Effect.gen(function* () {
        world.answer = (_, contents) =>
          hasCards(contents) ? refuseImages : accept;
        yield* world.send(levelUps(12));
        assert.deepStrictEqual(
          world.looks().map(([first]) => first),
          ["card", "embed", "embed"],
        );
        // Too large is about these images, and the next can be smaller.
        world.answer = (_, contents) =>
          hasCards(contents) ? refuse(413, null) : accept;
        yield* world.send(levelUps(12));
        assert.deepStrictEqual(
          world.looks().map(([first]) => first),
          ["card", "embed", "card", "embed"],
        );
      }),
    ),
  );
});

describe("a channel that keeps refusing", () => {
  for (const [why, status, code] of [
    ["the bot was removed", 403, 50001],
    ["the channel is gone", 404, 10003],
    ["the bot may not post", 403, 50013],
  ] as const) {
    it.effect(`is tried once an hour after a day: ${why}`, () => {
      const kv = memoryKv();
      return withWatchers(
        (world) =>
          Effect.gen(function* () {
            const isTried = Effect.gen(function* () {
              yield* world.send([levelUp()]);
              return world.looks().length > 0;
            });
            world.answer = () => refuse(status, code);
            // Once more after a day, to find out that nothing changed.
            for (let halfHours = 0; halfHours <= 48; halfHours++) {
              assert.isTrue(yield* isTried);
              yield* TestClock.adjust("30 minutes");
            }
            world.drawn.length = 0;
            assert.isFalse(yield* isTried);
            assert.lengthOf(world.drawn, 0);
            yield* TestClock.adjust("30 minutes");
            assert.isTrue(yield* isTried);
            yield* TestClock.adjust("30 minutes");
            assert.isFalse(yield* isTried);

            world.answer = () => accept;
            yield* TestClock.adjust("30 minutes");
            assert.isTrue(yield* isTried);
            assert.isTrue(yield* isTried);
            assert.strictEqual(kv.saved.size, 0);
          }),
        kv,
      );
    });
  }

  it.effect("starts over once it takes a message", () =>
    withWatchers((world) =>
      Effect.gen(function* () {
        const no = () => refuse(403, 50001);
        world.answer = no;
        yield* world.send([levelUp()]);
        yield* TestClock.adjust("23 hours");
        world.answer = () => accept;
        yield* world.send([levelUp()]);
        yield* TestClock.adjust("2 hours");
        world.answer = no;
        world.posted.length = 0;
        yield* world.send([levelUp()]);
        yield* world.send([levelUp()]);
        assert.lengthOf(world.posted, 2);
      }),
    ),
  );

  it.effect("gets embeds between the tries when it only refuses images", () => {
    const kv = memoryKv();
    return withWatchers(
      (world) =>
        Effect.gen(function* () {
          const attempt = Effect.gen(function* () {
            yield* world.send([levelUp()]);
            return world.looks().flat();
          });
          world.answer = (_, contents) =>
            hasCards(contents) ? refuseImages : accept;
          assert.deepStrictEqual(yield* attempt, ["card", "embed"]);
          yield* TestClock.adjust("24 hours");
          assert.deepStrictEqual(yield* attempt, ["card", "embed"]);
          assert.deepStrictEqual(yield* attempt, ["embed"]);

          world.answer = () => accept;
          assert.deepStrictEqual(yield* attempt, ["embed"]);
          yield* TestClock.adjust("1 hour");
          assert.deepStrictEqual(yield* attempt, ["card"]);
          assert.strictEqual(kv.saved.size, 0);
        }),
      kv,
    );
  });

  it.effect("is saved once for all messages, and only when it changed", () => {
    const kv = memoryKv();
    const put = vi.spyOn(kv.namespace, "put");
    const remove = vi.spyOn(kv.namespace, "delete");
    const count = () => put.mock.calls.length + remove.mock.calls.length;
    return withWatchers(
      (world) =>
        Effect.gen(function* () {
          world.answer = (_, contents) =>
            hasCards(contents) ? refuseImages : accept;
          yield* world.send(levelUps(30));
          world.answer = () => refuse(403, 50001);
          yield* world.send(levelUps(30));
          assert.strictEqual(count(), 2);

          world.answer = () => accept;
          yield* world.send(levelUps(30));
          assert.strictEqual(count(), 3);
          assert.strictEqual(kv.saved.size, 0);
          yield* world.send(levelUps(30));
          assert.strictEqual(count(), 3);
        }),
      kv,
    );
  });

  it.effect("isn't one when all of Discord is down", () => {
    const kv = memoryKv();
    return withWatchers(
      (world) =>
        Effect.gen(function* () {
          world.answer = () => refuse(502, null);
          yield* world.send(levelUps(12));
          assert.lengthOf(world.posted, 1);
          assert.strictEqual(kv.saved.size, 0);
        }),
      kv,
    );
  });

  it.effect("doesn't stop the others", () =>
    withWatchers((world) =>
      Effect.gen(function* () {
        yield* watchClan;
        world.answer = (channel) =>
          channel === "clan-channel" ? refuse(403, 50001) : accept;
        yield* world.send(levelUps(12));
        assert.deepStrictEqual(
          world.posted.map(({ channel }) => channel).toSorted(),
          ["clan-channel", "player-channel", "player-channel"],
        );
      }),
    ),
  );
});

describe("what is posted again", () => {
  it.effect("goes to that channel alone", () =>
    withWatchers(({ sendAgain, posted }) =>
      Effect.gen(function* () {
        yield* watchClan;
        const result = yield* sendAgain([levelUp()], "clan-channel");
        assert.deepInclude(result, { wanted: 1, messages: 1 });
        assert.deepStrictEqual(
          posted.map(({ channel }) => channel),
          ["clan-channel"],
        );
      }),
    ),
  );

  it.effect("doesn't go to a channel that doesn't watch the player", () =>
    withWatchers(({ sendAgain, posted }) =>
      Effect.gen(function* () {
        assert.isNull(yield* sendAgain([levelUp()], "other-channel"));
        assert.isNull(yield* sendAgain([levelUp()], "clan-channel"));
        assert.lengthOf(posted, 0);
      }),
    ),
  );

  it.effect("goes through the filters of the channel, unless told not to", () =>
    withWatchers(({ sendAgain, posted }) =>
      Effect.gen(function* () {
        // By default a channel gets no level below 50.
        const filtered = yield* sendAgain([levelUp(10)], "player-channel");
        assert.deepInclude(filtered, { wanted: 0, messages: 0 });
        assert.lengthOf(posted, 0);

        const forced = yield* sendAgain([levelUp(10)], "player-channel", {
          ignoreFilters: true,
        });
        assert.deepInclude(forced, { wanted: 1, messages: 1 });
        assert.lengthOf(posted, 1);
      }),
    ),
  );

  it.effect("says why Discord refused it", () =>
    withWatchers((world) =>
      Effect.gen(function* () {
        world.answer = () => refuse(403, 50001);
        const result = yield* world.sendAgain([levelUp()], "player-channel");
        assert.deepInclude(result, { wanted: 1, messages: 0 });
        assert.nestedPropertyVal(
          result,
          "error.message",
          "Discord message failed (403): refused",
        );
      }),
    ),
  );

  it.effect("is tried where we stopped trying, and starts that again", () => {
    const kv = memoryKv();
    return withWatchers(
      (world) =>
        Effect.gen(function* () {
          world.answer = () => refuse(403, 50001);
          yield* world.send([levelUp()]);
          yield* TestClock.adjust("24 hours");
          yield* world.send([levelUp()]);
          world.posted.length = 0;
          yield* world.send([levelUp()]);
          assert.lengthOf(world.posted, 0);

          world.answer = () => accept;
          yield* world.sendAgain([levelUp()], "player-channel");
          yield* world.send([levelUp()]);
          assert.lengthOf(world.posted, 2);
          assert.strictEqual(kv.saved.size, 0);
        }),
      kv,
    );
  });
});

it.effect("a KV that is down stops nothing", () =>
  withWatchers(
    (world) =>
      Effect.gen(function* () {
        world.answer = () => refuse(403, 50001);
        yield* world.send([levelUp()]);
        yield* world.send([levelUp()]);
        assert.lengthOf(world.posted, 2);
      }),
    memoryKv({ isDown: true, isFull: true }),
  ),
);
