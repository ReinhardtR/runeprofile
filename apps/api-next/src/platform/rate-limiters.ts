import { Context, Effect, Layer, Option } from "effect";
import { Headers, type HttpServerRequest } from "effect/http";

type Name =
  "search" | "customize" | "public" | "publicWithKey" | "publicPartner";

/** Cloudflare says who it is. The other header is there on a dev machine. */
export const addressOf = ({ headers }: HttpServerRequest.HttpServerRequest) =>
  Headers.get(headers, "cf-connecting-ip").pipe(
    Option.orElse(() =>
      Option.map(
        Headers.get(headers, "x-forwarded-for"),
        (list) => list.split(",")[0]?.trim() ?? "",
      ),
    ),
    Option.getOrElse(() => ""),
  );

export class RateLimiters extends Context.Service<
  RateLimiters,
  {
    /** False when this key did it too often. */
    readonly allows: (name: Name, key: string) => Effect.Effect<boolean>;
  }
>()("runeprofile/RateLimiters") {
  static readonly layer = (limiters: Record<Name, RateLimit>) =>
    Layer.succeed(RateLimiters, {
      allows: (name, key) =>
        Effect.promise(() => limiters[name].limit({ key })).pipe(
          Effect.map(({ success }) => success),
        ),
    });
}
