import { Context, Effect, Layer, Option, Schedule, Schema } from "effect";
import {
  HttpClient,
  type HttpClientError,
  HttpClientRequest,
  type HttpClientResponse,
} from "effect/http";

import { DiscordBot } from "./discord-bot.ts";
import * as DiscordClient from "./discord-client.ts";
import type { Embed } from "./embeds.ts";
import { NO_MENTIONS } from "./no-mentions.ts";

export interface Card {
  readonly png: Uint8Array<ArrayBuffer>;
  /** All there is for someone who can't see the image. */
  readonly alt: string;
}

export type Contents = ReadonlyArray<Card | Embed>;

/** What Discord takes in one message, of embeds and of files. */
export const MAX_PER_MESSAGE = 10;

/** Discord says no, and why. */
export class DiscordRefusal extends Schema.TaggedError<DiscordRefusal>()(
  "DiscordRefusal",
  {
    status: Schema.Finite,
    /** One of Discord's own codes. */
    code: Schema.NullOr(Schema.Finite),
    body: Schema.String,
  },
) {
  override get message() {
    return `Discord message failed (${this.status}): ${this.body}`;
  }
}

export type NotPosted = DiscordRefusal | HttpClientError.HttpClientError;

const Refused = Schema.fromJsonString(Schema.Struct({ code: Schema.Finite }));

const refusalOf = (status: number, body: string) =>
  new DiscordRefusal({
    status,
    code: Option.match(Schema.decodeOption(Refused)(body), {
      onNone: () => null,
      onSome: ({ code }) => code,
    }),
    body: body.slice(0, 500),
  });

/** The background of a card, so the line next to it doesn't show. */
const CARD_COLOR = 0x0d0d0c;

const isCard = (content: Card | Embed): content is Card => "png" in content;

/**
 * Every card has its own embed: Discord makes that small and sharp. Without one
 * it crops them into a gallery.
 */
const bodyOf = (contents: Contents) => {
  const cards: Array<Card> = [];
  const fileName = (id: number) => `activity-${id}.png`;
  const embeds = contents.map((content) => {
    if (!isCard(content)) return content;
    const id = cards.push(content) - 1;
    return {
      image: { url: `attachment://${fileName(id)}` },
      color: CARD_COLOR,
    };
  });
  if (cards.length === 0) {
    return HttpClientRequest.bodyJsonUnsafe({ ...NO_MENTIONS, embeds });
  }
  const attachments = cards.map((card, id) => ({
    id,
    filename: fileName(id),
    description: card.alt,
  }));
  const form = new FormData();
  form.append(
    "payload_json",
    JSON.stringify({ ...NO_MENTIONS, embeds, attachments }),
  );
  cards.forEach((card, id) => {
    const file = new Blob([card.png], { type: "image/png" });
    form.append(`files[${id}]`, file, fileName(id));
  });
  return HttpClientRequest.bodyFormData(form);
};

export class DiscordMessages extends Context.Service<
  DiscordMessages,
  {
    /** One message, with at most `MAX_PER_MESSAGE` of them. */
    readonly post: (
      channel: string,
      contents: Contents,
    ) => Effect.Effect<void, NotPosted>;
  }
>()("runeprofile/DiscordMessages") {
  static readonly layer = Layer.effect(
    DiscordMessages,
    Effect.gen(function* () {
      const { token } = yield* DiscordBot;
      const http = (yield* DiscordClient.make(token)).pipe(
        HttpClient.timeout("10 seconds"),
        // Also when it went well, or the connection stays open.
        HttpClient.tap(({ text }) =>
          Effect.ignore(Effect.timeout(text, "2 seconds")),
        ),
        // Many messages after each other can go over a short limit. When it is a
        // long one, there is no time left to post after it.
        HttpClient.retryTransient({
          retryOn: "response-only",
          times: 1,
          schedule: Schedule.spaced("1 second").pipe(
            Schedule.setInputType<HttpClientResponse.HttpClientResponse>(),
            Schedule.while(({ input }) => input.status === 429),
            Schedule.while(HttpClient.retryAfterAtMost("10 seconds")),
          ),
        }),
      );

      const post = Effect.fn("DiscordMessages.post")(
        function* (channel: string, contents: Contents) {
          const { status, text } = yield* http.execute(
            HttpClientRequest.post(`/channels/${channel}/messages`).pipe(
              bodyOf(contents),
            ),
          );
          if (status < 300) return;
          const body = yield* Effect.orElseSucceed(text, () => "");
          return yield* refusalOf(status, body);
        },
        // Would send the ids of our own logs along.
        Effect.provideService(HttpClient.TracerPropagationEnabled, false),
      );

      return DiscordMessages.of({ post });
    }),
  );
}
