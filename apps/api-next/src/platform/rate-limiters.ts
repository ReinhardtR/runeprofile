import { Context, Effect, Layer } from "effect";

type Name = "public" | "publicWithKey" | "publicPartner";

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
