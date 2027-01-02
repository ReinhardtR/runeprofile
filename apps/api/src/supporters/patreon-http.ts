import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { InvalidSignature } from "../platform/invalid-signature.ts";
import { addToLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";
import { Patreon } from "./patreon.ts";
import { Supporters } from "./supporters.ts";

export const PatreonHttp = HttpApiBuilder.group(
  Api,
  "patreon",
  Effect.fnUntraced(function* (handlers) {
    const patreon = yield* Patreon;
    const supporters = yield* Supporters;
    return handlers.handle(
      "webhook",
      Effect.fnUntraced(function* ({ request: { headers, text } }) {
        const body = yield* Effect.orDie(text);
        const signature = headers["x-patreon-signature"] ?? "";
        if (!(yield* patreon.isSigned(body, signature))) {
          return yield* new InvalidSignature();
        }
        const eventType = headers["x-patreon-event"] ?? "";
        const event = yield* patreon.readEvent(eventType, body);
        const isChanged =
          event !== null && (yield* supporters.applyEvent(event));
        yield* addToLog({
          patreon_event: eventType,
          patreon_tier: event?.tier ?? null,
          patreon_changed: isChanged,
        });
        return { message: "Received" as const };
      }),
    );
  }),
);
