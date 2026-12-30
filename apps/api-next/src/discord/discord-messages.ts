import { Context, Effect, Layer, Option, Schema } from "effect";
import type { TimeoutError } from "effect/Cause";
import {
  HttpClient,
  type HttpClientError,
  HttpClientRequest,
  type HttpClientResponse,
} from "effect/http";

import { DiscordBot } from "./discord-bot.ts";
import * as DiscordClient from "./discord-client.ts";
import type { Embed } from "./embeds.ts";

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

export type NotPosted =
  DiscordRefusal | HttpClientError.HttpClientError | TimeoutError;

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
  const cards = contents.filter(isCard);
  const fileNameOf = (card: Card) => `activity-${cards.indexOf(card)}.png`;
  const embeds = contents.map((content) =>
    isCard(content)
      ? {
          image: { url: `attachment://${fileNameOf(content)}` },
          color: CARD_COLOR,
        }
      : content,
  );
  if (cards.length === 0) {
    return HttpClientRequest.bodyJsonUnsafe({ embeds });
  }
  const attachments = cards.map((card, id) => ({
    id,
    filename: fileNameOf(card),
    description: card.alt,
  }));
  const form = new FormData();
  form.append("payload_json", JSON.stringify({ embeds, attachments }));
  cards.forEach((card, i) => {
    const file = new Blob([card.png], { type: "image/png" });
    form.append(`files[${i}]`, file, fileNameOf(card));
  });
  return HttpClientRequest.bodyFormData(form);
};

/** Longer than that and there is no time left to post after it. */
const MAX_WAIT_SECONDS = 10;

const waitOf = ({ headers }: HttpClientResponse.HttpClientResponse) =>
  Number(headers["retry-after"] ?? 1);

const TIME_LIMIT = "10 seconds";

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
      const http = yield* DiscordClient.make(token);

      const post = Effect.fn("DiscordMessages.post")(function* (
        channel: string,
        contents: Contents,
      ) {
        const request = HttpClientRequest.post(
          `/channels/${channel}/messages`,
        ).pipe(bodyOf(contents));
        const send = Effect.gen(function* () {
          const response = yield* http.execute(request);
          // Also when it went well, or the connection stays open.
          const body = yield* Effect.orElseSucceed(response.text, () => "");
          return { response, body };
        }).pipe(
          Effect.timeout(TIME_LIMIT),
          // Would send the ids of our own logs along.
          Effect.provideService(HttpClient.TracerPropagationEnabled, false),
        );
        const first = yield* send;
        const wait = waitOf(first.response);
        // Many messages after each other can go over a short limit.
        const { response, body } =
          first.response.status === 429 && wait <= MAX_WAIT_SECONDS
            ? yield* Effect.andThen(Effect.sleep(`${wait} seconds`), send)
            : first;
        if (response.status >= 300)
          return yield* refusalOf(response.status, body);
      });

      return DiscordMessages.of({ post });
    }),
  );
}
