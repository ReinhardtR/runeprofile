import { Clock, DateTime, Effect, Layer, Ref } from "effect";
import { HttpClient } from "effect/http";

import { differences } from "./differences.ts";
import { NewIds } from "./new-ids.ts";
import type { Answer, Happened, Request } from "./side.ts";
import { parseText } from "./sites.ts";
import { NOTHING, type Path, Twin, type Visit, visitor } from "./twin.ts";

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
      const last = { before: NOTHING, after: NOTHING };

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
          body: parseText(text.replaceAll(new URL(url).origin, "")),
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
        path: Path,
        headers: Request["headers"] = {},
      ) {
        const from = visitor(yield* Ref.updateAndGet(visitors, (n) => n + 1));
        const all = { "cf-connecting-ip": from, ...headers };
        const pathAfter = (previous: Answer) =>
          typeof path === "string" ? path : path(previous);
        const own = pathAfter(last.before);
        const before = yield* ask(urls.before + own, all);
        const after = yield* ask(urls.after + pathAfter(last.after), all);
        last.before = before.answers[0] ?? NOTHING;
        last.after = after.answers[0] ?? NOTHING;
        visits.push({
          kind,
          path: own,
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
        return last.before;
      });

      return Twin.of({
        get: (...args) => Effect.orDie(get(...args)),
        visits,
        send: () => askOnly,
        sendTogether: () => askOnly,
        later: () => askOnly,
        now: DateTime.now,
        changeSites: () => askOnly,
        arrange: () => askOnly,
        putKv: () => askOnly,
        putFile: () => askOnly,
      });
    }),
  );
