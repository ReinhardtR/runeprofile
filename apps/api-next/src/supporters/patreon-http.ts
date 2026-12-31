import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { addToLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";
import { InvalidSignature } from "./patreon-api.ts";
import { Patreon } from "./patreon.ts";
import { Supporters } from "./supporters.ts";

export const PatreonHttp = HttpApiBuilder.group(
  Api,
  "patreon",
  Effect.fnUntraced(function* (handlers) {
    const patreon = yield* Patreon;
    const supporters = yield* Supporters;
    return handlers.handle(
      "hear",
      Effect.fnUntraced(function* ({ request: { headers, text } }) {
        const body = yield* Effect.orDie(text);
        const signature = headers["x-patreon-signature"] ?? "";
        if (!(yield* patreon.isSigned(body, signature))) {
          return yield* new InvalidSignature();
        }
        const event = headers["x-patreon-event"] ?? "";
        const news = yield* patreon.readNews(event, body);
        const isChanged = news !== null && (yield* supporters.hear(news));
        yield* addToLog({
          patreon_event: event,
          patreon_tier: news?.tier ?? null,
          patreon_changed: isChanged,
        });
        return { message: "Received" as const };
      }),
    );
  }),
);
