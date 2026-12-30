import { Array, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "../site/api.ts";
import { Cards } from "./cards.ts";
import { DiscordBot, isPublicBot } from "./discord-bot.ts";
import {
  type Contents,
  DiscordMessages,
  MAX_PER_MESSAGE,
} from "./discord-messages.ts";
import { embedOf } from "./embeds.ts";
import { Forbidden, type Simulated } from "./simulate-api.ts";

export const SimulateHttp = HttpApiBuilder.group(
  Api,
  "simulate",
  Effect.fnUntraced(function* (handlers) {
    const { applicationId } = yield* DiscordBot;
    const discordMessages = yield* DiscordMessages;
    const cards = yield* Cards;

    const refusePublicBot = isPublicBot(applicationId)
      ? Effect.fail(
          new Forbidden({
            message: "Simulate endpoint is disabled in production.",
          }),
        )
      : Effect.void;

    const playerOf = ({ rsn, accountType }: Simulated) => ({
      username: rsn,
      accountType,
    });

    const draw = Effect.fnUntraced(function* (simulated: Simulated) {
      const portrait = yield* cards.portraitOf(simulated.rsn);
      return yield* Effect.forEach(simulated.activities, (activity) =>
        cards.draw({
          ...playerOf(simulated),
          badge: simulated.badge,
          portrait,
          activity,
        }),
      );
    });

    return handlers.handleAll({
      post: Effect.fnUntraced(function* ({ payload }) {
        yield* refusePublicBot;
        const contents: Contents =
          payload.format === "cards"
            ? yield* draw(payload)
            : payload.activities.map((activity, i) =>
                embedOf(applicationId, playerOf(payload), activity, i),
              );
        yield* Effect.forEach(
          Array.chunksOf(contents, MAX_PER_MESSAGE),
          (batch) =>
            Effect.orDie(discordMessages.post(payload.channelId, batch)),
        );
        return { sent: contents.length };
      }),

      previewCard: Effect.fnUntraced(function* ({ payload }) {
        yield* refusePublicBot;
        const [card] = yield* draw({
          ...payload,
          activities: [payload.activities[0]],
        });
        return card.png;
      }),
    });
  }),
);
