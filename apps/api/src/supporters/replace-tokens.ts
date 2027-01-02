import { Clock, Context, Duration, Effect, Layer, Result } from "effect";
import { Mac } from "effect/crypto";
import { Base64 } from "effect/encoding";

import {
  type PatreonError,
  PatreonStateMismatch,
} from "@runeprofile/contract/site/errors";

import * as PatreonSettings from "./patreon-settings.ts";

export const REPLACE_TOKEN_LIFETIME = Duration.minutes(15);

/**
 * That a session may choose which profile a Patreon leaves, for in a cookie.
 * Signed, so nobody can make one for the Patreon of someone else.
 */
export class ReplaceTokens extends Context.Service<
  ReplaceTokens,
  {
    readonly create: (owner: {
      readonly userId: string;
      readonly sessionHash: string;
    }) => Effect.Effect<string, PatreonError>;
    /** The id of the user, for as long as it lasts. */
    readonly read: (
      text: string,
      sessionHash: string,
    ) => Effect.Effect<string, PatreonStateMismatch | PatreonError>;
  }
>()("runeprofile/ReplaceTokens") {
  static readonly layer = Layer.effect(
    ReplaceTokens,
    Effect.gen(function* () {
      const mac = yield* Mac.Mac;
      const patreonSettings = yield* PatreonSettings.make;

      const encoder = new TextEncoder();
      const signingKey = Effect.flatMap(
        patreonSettings.required("PATREON_CLIENT_SECRET"),
        (secret) =>
          Effect.orDie(Mac.key(Mac.hmacSha256, encoder.encode(secret))),
      );

      const create = Effect.fn("ReplaceTokens.create")(function* ({
        userId,
        sessionHash,
      }: {
        readonly userId: string;
        readonly sessionHash: string;
      }) {
        const expiresAt =
          (yield* Clock.currentTimeMillis) +
          Duration.toMillis(REPLACE_TOKEN_LIFETIME);
        const content = [userId, sessionHash, expiresAt].join(".");
        const signature = yield* Effect.orDie(
          mac.sign(yield* signingKey, encoder.encode(content)),
        );
        return `${content}.${Base64.encode(signature)}`;
      });

      const read = Effect.fn("ReplaceTokens.read")(function* (
        text: string,
        sessionHash: string,
      ) {
        const key = yield* signingKey;
        const end = text.lastIndexOf(".");
        const content = text.slice(0, end);
        const signature = Base64.decode(text.slice(end + 1));
        const isOurs =
          Result.isSuccess(signature) &&
          (yield* Effect.orDie(
            mac.verify(key, signature.success, encoder.encode(content)),
          ));
        const [userId = "", session, expiresAt] = content.split(".");
        const isValid =
          isOurs &&
          session === sessionHash &&
          Number(expiresAt) > (yield* Clock.currentTimeMillis);
        return isValid ? userId : yield* new PatreonStateMismatch();
      });

      return ReplaceTokens.of({ create, read });
    }),
  );
}
