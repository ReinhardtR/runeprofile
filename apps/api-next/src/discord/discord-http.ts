import { ByteSize, Effect, Layer, Option, Schema } from "effect";
import { SecureRandom, Signature } from "effect/crypto";
import { Hex } from "effect/encoding";
import {
  HttpIncomingMessage,
  type HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { RequestTooLarge } from "@runeprofile/contract/site/errors";

import { RequestLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";
import { DiscordBot } from "./discord-bot.ts";
import { SUB_COMMAND, SUB_COMMAND_GROUP } from "./option-types.ts";
import * as Watch from "./watch.ts";

/** A few times what Discord sends. */
const MAX_BODY = ByteSize.kibibytes(128);

const readBody = ({ text }: HttpServerRequest.HttpServerRequest) =>
  text.pipe(
    Effect.provideService(HttpIncomingMessage.MaxBodySize, MAX_BODY),
    Effect.catch(({ reason }) =>
      reason._tag === "RequestParseError" && reason.reason === "BodyTooLarge"
        ? Effect.fail(new RequestTooLarge())
        : Effect.die(reason),
    ),
  );

const Loggable = Schema.fromJsonString(
  Schema.Struct({
    type: Schema.optional(Schema.Finite),
    data: Schema.optional(
      Schema.Struct({ name: Schema.optional(Schema.String) }),
    ),
  }),
);

const logInteraction = Effect.fnUntraced(function* (body: string) {
  const interaction = Schema.decodeOption(Loggable)(body);
  if (Option.isNone(interaction)) return;
  const { type, data } = interaction.value;
  const log = yield* RequestLog;
  yield* log.add({
    discord_interaction_type: type ?? null,
    discord_command: data?.name ?? null,
  });
});

/** The numbers that Discord has for these. */
const PING = 1;
const COMMAND = 2;
const AUTOCOMPLETE = 4;
const MESSAGE = 4;
const CHOICES = 8;

const SubCommand = Schema.Struct({
  type: Schema.Literal(SUB_COMMAND),
  name: Schema.String,
  options: Schema.optional(
    Schema.Array(
      Schema.Struct({
        name: Schema.String,
        value: Schema.Unknown,
        focused: Schema.optional(Schema.Boolean),
      }),
    ),
  ),
});

const Interaction = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({ type: Schema.Literal(PING) }),
    Schema.Struct({
      type: Schema.Literals([COMMAND, AUTOCOMPLETE]),
      channel: Schema.Struct({ id: Schema.String }),
      data: Schema.Struct({
        name: Schema.Literal("watch"),
        options: Schema.Tuple([
          Schema.Union([
            SubCommand,
            Schema.Struct({
              type: Schema.Literal(SUB_COMMAND_GROUP),
              name: Schema.String,
              options: Schema.Tuple([SubCommand]),
            }),
          ]),
        ]),
      }),
    }),
  ]),
);

const TEXT = { contentType: "text/plain;charset=UTF-8" };
const badSignature = HttpServerResponse.text("Bad Request", {
  ...TEXT,
  status: 401,
});
const unknownType = HttpServerResponse.jsonUnsafe(
  { error: "Unknown Type" },
  { status: 400 },
);

export const DiscordHttp = HttpApiBuilder.group(
  Api,
  "discord",
  Effect.fnUntraced(function* (handlers) {
    const watch = yield* Watch.make;
    const signatures = yield* Signature.Signature;
    const { publicKey } = yield* DiscordBot;

    const isFromDiscord = Effect.fnUntraced(
      function* (
        headers: HttpServerRequest.HttpServerRequest["headers"],
        body: string,
      ) {
        const signature = yield* Effect.fromResult(
          Hex.decode(headers["x-signature-ed25519"] ?? ""),
        );
        const timestamp = headers["x-signature-timestamp"] ?? "";
        const key = yield* Effect.fromResult(Hex.decode(publicKey)).pipe(
          Effect.flatMap((bytes) =>
            Signature.publicKey(Signature.ed25519, bytes),
          ),
          Effect.orDie,
        );
        return yield* signatures
          .verify(key, signature, new TextEncoder().encode(timestamp + body))
          .pipe(Effect.orDie);
      },
      Effect.catchTag("EncodingError", () => Effect.succeed(false)),
    );

    const answer = Effect.fnUntraced(function* (
      interaction: typeof Interaction.Type,
    ) {
      if (interaction.type === PING) return { type: PING };
      const [first] = interaction.data.options;
      const isGroup = first.type === SUB_COMMAND_GROUP;
      const { name, options = [] } = isGroup ? first.options[0] : first;
      const command: Watch.SubCommand = {
        group: isGroup ? first.name : "",
        name,
        channel: interaction.channel.id,
        options: Object.fromEntries(
          options.map(({ name, value }) => [name, value]),
        ),
      };
      if (interaction.type === COMMAND) {
        return { type: MESSAGE, data: { content: yield* watch.run(command) } };
      }
      const focused = options.find(({ focused }) => focused);
      const choices =
        focused &&
        (yield* watch.suggest(
          focused.name,
          String(focused.value),
          command.options,
        ));
      return { type: CHOICES, data: { choices } };
    });

    return handlers
      .handleRaw("status", () =>
        Effect.succeed(HttpServerResponse.text("Operational🔥", TEXT)),
      )
      .handleRaw(
        "interact",
        Effect.fnUntraced(function* ({ request }) {
          const body = yield* readBody(request);
          yield* logInteraction(body);
          if (!(yield* isFromDiscord(request.headers, body))) {
            return badSignature;
          }
          const interaction = Schema.decodeOption(Interaction)(body);
          return Option.isSome(interaction)
            ? HttpServerResponse.jsonUnsafe(yield* answer(interaction.value))
            : unknownType;
        }),
      );
  }),
).pipe(
  Layer.provide(Signature.layerWebCrypto),
  Layer.provide(SecureRandom.layerWebCrypto),
);
