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
import { type Topic, topicsOf } from "./topics.ts";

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

    const prepareCards = Effect.fnUntraced(function* (simulated: Simulated) {
      const portrait = yield* cards.portraitOf(simulated.rsn);
      return (topic: Topic) =>
        cards.draw({
          ...playerOf(simulated),
          badge: simulated.badge,
          portrait,
          topic,
        });
    });

    return handlers.handleAll({
      post: Effect.fnUntraced(function* ({ payload }) {
        yield* refusePublicBot;
        const topics = topicsOf(payload.activities);
        const contents: Contents =
          payload.format === "cards"
            ? yield* Effect.forEach(topics, yield* prepareCards(payload))
            : topics.map((topic, i) =>
                embedOf(applicationId, playerOf(payload), topic, i),
              );
        yield* Effect.forEach(
          Array.chunksOf(contents, MAX_PER_MESSAGE),
          (batch) =>
            Effect.orDie(discordMessages.post(payload.channelId, batch)),
        );
        return { sent: payload.activities.length };
      }),

      previewCard: Effect.fnUntraced(function* ({ payload }) {
        yield* refusePublicBot;
        const { activities } = payload;
        const [first = activities[0]] = topicsOf(activities);
        const cardOf = yield* prepareCards(payload);
        const { png } = yield* cardOf(first);
        return png;
      }),
    });
  }),
);
