import { Clock, DateTime, Effect, Layer, Ref } from "effect";
import { HttpClient } from "effect/http";

import type { Answer, Happened, Request } from "./Side.ts";
import { read } from "./Sites.ts";
import { NOTHING, Twin, type Visit, visitor } from "./Twin.ts";
import { NewIds, differences } from "./differences.ts";

const askOnly = Effect.die(
  "This needs sides that we start ourselves: leave out the URLs",
);

/** For sides that already run somewhere. Only sees what they answer. */
export const layer = (urls: {
  readonly before: string;
  readonly after: string;
}) =>
  Layer.effect(
    Twin,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const visitors = yield* Ref.make(0);
      const visits: Array<Visit> = [];

      const ask = Effect.fnUntraced(function* (
        url: string,
        headers: Request["headers"],
      ) {
        const start = yield* Clock.currentTimeMillis;
        const response = yield* client.get(url, { headers });
        const text = yield* response.text;
        const milliseconds = (yield* Clock.currentTimeMillis) - start;
        const answer: Answer = {
          status: response.status,
          headers: response.headers,
          // Links in an answer have the address of the side that gave it.
          body: read(text.replaceAll(new URL(url).origin, "")),
        };
        return {
          answers: [answer],
          changes: [],
          notes: [],
          calls: [],
          milliseconds,
          ids: 0,
        } satisfies Happened;
      });

      const get = Effect.fn("Twin.get")(function* (
        kind: string,
        path: string,
        headers: Request["headers"] = {},
      ) {
        const from = visitor(yield* Ref.updateAndGet(visitors, (n) => n + 1));
        const all = { "cf-connecting-ip": from, ...headers };
        const before = yield* ask(urls.before + path, all);
        const after = yield* ask(urls.after + path, all);
        visits.push({
          kind,
          path,
          different: differences(before, after, new NewIds()),
          did: {
            statuses: before.answers.map(({ status }) => status),
            rows: 0,
            storage: 0,
            calls: 0,
            errors: [],
          },
          before: before.milliseconds,
          after: after.milliseconds,
        });
        return before.answers[0] ?? NOTHING;
      });

      return Twin.of({
        get: (...args) => Effect.orDie(get(...args)),
        visits,
        send: () => askOnly,
        sendTogether: () => askOnly,
        later: () => askOnly,
        now: DateTime.now,
        change: () => askOnly,
        arrange: () => askOnly,
        putKv: () => askOnly,
        putFile: () => askOnly,
      });
    }),
  );
