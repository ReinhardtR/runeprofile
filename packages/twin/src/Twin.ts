import { Clock, Context, Effect, Layer, Ref } from "effect";
import { HttpClient } from "effect/http";

import { type Answer, differences } from "./differences.ts";

export interface Visit {
  readonly kind: string;
  readonly path: string;
  /** What isn't the same in the two answers. */
  readonly different: ReadonlyArray<string>;
  /** In milliseconds. */
  readonly before: number;
  readonly after: number;
}

/** The API of today and the new one, each on its own copy of the same data. */
export class Twin extends Context.Service<
  Twin,
  {
    /** Asks both, notes what is different, and gives today's answer. */
    readonly get: (kind: string, path: string) => Effect.Effect<Answer>;
    readonly visits: ReadonlyArray<Visit>;
  }
>()("runeprofile/Twin") {
  static readonly layer = (urls: {
    readonly before: string;
    readonly after: string;
  }) =>
    Layer.effect(
      Twin,
      Effect.gen(function* () {
        const client = yield* HttpClient.HttpClient;
        const visitors = yield* Ref.make(0);
        const visits: Array<Visit> = [];

        const ask = Effect.fnUntraced(function* (url: string, visitor: string) {
          const start = yield* Clock.currentTimeMillis;
          const response = yield* client.get(url, {
            headers: { "cf-connecting-ip": visitor },
          });
          const text = yield* response.text;
          const time = (yield* Clock.currentTimeMillis) - start;
          const isJson = response.headers["content-type"]?.includes("json");
          // Links in an answer have the address of the side that gave it.
          const body = text.replaceAll(new URL(url).origin, "");
          const answer: Answer = {
            status: response.status,
            headers: response.headers,
            body: isJson ? JSON.parse(body) : body,
          };
          return { answer, time };
        });

        const get = Effect.fn("Twin.get")(function* (
          kind: string,
          path: string,
        ) {
          // Everyone is someone else, so nobody runs into a rate limit.
          const n = yield* Ref.updateAndGet(visitors, (n) => n + 1);
          const visitor = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
          const before = yield* ask(urls.before + path, visitor);
          const after = yield* ask(urls.after + path, visitor);
          visits.push({
            kind,
            path,
            different: differences(before.answer, after.answer),
            before: before.time,
            after: after.time,
          });
          return before.answer;
        });

        return Twin.of({
          get: (kind, path) => Effect.orDie(get(kind, path)),
          visits,
        });
      }),
    );
}
