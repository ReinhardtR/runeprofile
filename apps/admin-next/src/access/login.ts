import { Context, Effect, Layer, Schema } from "effect";
import { SecureRandom, Signature } from "effect/crypto";
import { Jwks, Jwt } from "effect/jose";

import { Env } from "../platform/env.ts";
import { AccessConfig } from "./access-config.ts";
import { AccessKeys } from "./access-keys.ts";
import { Forbidden } from "./forbidden.ts";

const Claims = Schema.Struct({ email: Schema.String });

/** Whose token it is that Cloudflare Access sent along. */
export class Login extends Context.Service<
  Login,
  {
    /** Refuses everything that isn't proven to be the admin. */
    readonly verify: (
      token: string | undefined,
    ) => Effect.Effect<void, Forbidden>;
  }
>()("runeprofile/admin/Login") {
  static readonly layerNoDeps = Layer.effect(
    Login,
    Effect.gen(function* () {
      const env = yield* Env;
      const accessKeys = yield* AccessKeys;
      const signature = yield* Signature.Signature;

      return Login.of({
        verify: Effect.fn("Login.verify")(
          function* (token) {
            if (token === undefined) return yield* new Forbidden();
            const config = yield* Schema.decodeUnknownEffect(AccessConfig)(env);
            const { claims } = yield* Jwt.verifyWithKeySet(Claims, token, {
              algorithms: ["RS256"],
              issuer: `https://${config.ACCESS_TEAM_DOMAIN}`,
              audience: config.ACCESS_APP_AUD,
              requiredClaims: ["exp", "iss", "aud"],
            }).pipe(
              Effect.provideService(
                Jwks.Jwks,
                yield* accessKeys.forTeam(config.ACCESS_TEAM_DOMAIN),
              ),
              Effect.provideService(Signature.Signature, signature),
            );
            if (
              claims.email.toLowerCase() !== config.ADMIN_EMAIL.toLowerCase()
            ) {
              return yield* new Forbidden();
            }
          },
          Effect.mapError(() => new Forbidden()),
        ),
      });
    }),
  );

  static readonly layer = this.layerNoDeps.pipe(
    Layer.provide([
      AccessKeys.layer,
      Signature.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
    ]),
  );
}
