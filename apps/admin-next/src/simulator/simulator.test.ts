import { assert, describe, it } from "@effect/vitest";
import { Effect, Struct } from "effect";

import { withWorker } from "../testing/worker.ts";
import type { CardPreview, Simulation } from "./simulator-api.ts";

const player = {
  rsn: "TestPlayer",
  accountType: { id: 1, key: "ironman", name: "Ironman" },
};
const activity: CardPreview["activity"] = {
  type: "level_up",
  data: { name: "Attack", level: 99 },
};
const simulation: Simulation = {
  ...player,
  channelId: "1",
  format: "cards",
  activities: [activity],
};

describe("the simulator", () => {
  it.live("asks the API to post", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* client.simulator.defaults(), {
          channelId: "1",
        });
        outside.answer = () => Response.json({ sent: 1 });
        const sent = yield* client.simulator.send({ payload: simulation });
        assert.deepStrictEqual(sent, { sent: 1 });
        const [request] = outside.requests;
        assert.strictEqual(
          request?.url,
          "https://api.example.com/simulate/discord",
        );
        assert.deepStrictEqual(
          yield* Effect.promise(async () => request?.json()),
          Struct.assign(simulation, { accountType: 1 }),
        );
      }),
    ),
  );

  it.live("shows a card without posting it", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        outside.answer = () =>
          new Response("a card", { headers: { "content-type": "image/png" } });
        const card = yield* client.simulator.preview({
          payload: { ...player, activity },
        });
        assert.strictEqual(new TextDecoder().decode(card), "a card");
        assert.deepStrictEqual(
          outside.requests.map(({ url }) => new URL(url).pathname),
          ["/simulate/discord/card-preview"],
        );
      }),
    ),
  );

  it.live("says why the API didn't", () =>
    withWorker(({ client, outside }) =>
      Effect.gen(function* () {
        const messageFor = Effect.fnUntraced(function* (
          answer: () => Response,
        ) {
          outside.answer = answer;
          const sent = client.simulator.send({ payload: simulation });
          return (yield* Effect.flip(sent)).message;
        });
        assert.strictEqual(
          yield* messageFor(() =>
            Response.json({ message: "Not here." }, { status: 403 }),
          ),
          "Not here.",
        );
        assert.strictEqual(
          yield* messageFor(() => new Response("", { status: 502 })),
          "The API gave an answer that we can't use (502).",
        );
        assert.strictEqual(
          yield* messageFor(() => {
            throw new Error("offline");
          }),
          "The API can't be reached.",
        );
        assert.strictEqual(
          yield* messageFor(() => Response.json({ hello: "there" })),
          "The API gave an answer that we can't use.",
        );
      }),
    ),
  );
});
