import { Clock, Effect, Layer, Redacted, Schema } from "effect";
import { SecureRandom, Signature } from "effect/crypto";
import { Jwk, Jwt } from "effect/jose";

export const TEAM = "test-team.cloudflareaccess.com";
export const AUDIENCE = "test-audience";
export const EMAIL = "admin@example.com";

const Claims = Schema.Struct({
  email: Schema.optionalKey(Schema.String),
  iss: Schema.optionalKey(Schema.String),
  aud: Schema.optionalKey(Schema.Array(Schema.String)),
  exp: Schema.optionalKey(Schema.Finite),
  nbf: Schema.optionalKey(Schema.Finite),
});
type Claims = typeof Claims.Type;

const signature = Signature.layerWebCrypto.pipe(
  Layer.provide(SecureRandom.layerWebCrypto),
);

export const newKeys = Effect.fnUntraced(function* (kid: string) {
  const pair = yield* Jwk.generateKeyPair({ algorithm: "RS256", kid });
  return {
    publicKey: pair.publicKey,
    privateKey: yield* Jwk.importPrivate(pair.privateKey, "RS256"),
  };
}, Effect.provide(signature));
export type Keys = Effect.Success<ReturnType<typeof newKeys>>;

export const claims = (changes: Partial<Claims> = {}) =>
  Effect.map(Clock.currentTimeMillis, (now): Claims => ({
    email: EMAIL,
    iss: `https://${TEAM}`,
    aud: [AUDIENCE],
    exp: Math.floor(now / 1000) + 600,
    ...changes,
  }));

export const sign = Effect.fnUntraced(function* (keys: Keys, claims: Claims) {
  const token = yield* Jwt.sign(Claims, claims, keys.privateKey);
  return Redacted.value(token);
}, Effect.provide(signature));

const base64 = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** Every way a login can be wrong, by name. */
export const badTokens = Effect.fnUntraced(function* (keys: Keys) {
  const good = yield* claims();
  const { exp = 0 } = good;
  const signed = yield* sign(keys, good);
  const [head = "", body = "", mark = ""] = signed.split(".");
  const without = (name: keyof Claims) => {
    const { [name]: _, ...rest } = good;
    return sign(keys, rest);
  };
  return {
    "no token": undefined,
    "an empty token": "",
    "not a token": "nonsense",
    "an expired token": yield* sign(keys, { ...good, exp: exp - 4000 }),
    "a token that isn't valid yet": yield* sign(keys, {
      ...good,
      nbf: exp,
    }),
    "another audience": yield* sign(keys, { ...good, aud: ["another"] }),
    "another email": yield* sign(keys, { ...good, email: "eve@example.com" }),
    "another issuer": yield* sign(keys, {
      ...good,
      iss: "https://evil-team.cloudflareaccess.com",
    }),
    "another key with the same id": yield* sign(yield* newKeys("one"), good),
    "a key nobody knows": yield* sign(yield* newKeys("two"), good),
    "alg none": `${base64({ alg: "none", kid: "one" })}.${body}.`,
    "alg none that keeps the signature": `${base64({ alg: "none", kid: "one" })}.${body}.${mark}`,
    "alg HS256": `${base64({ alg: "HS256", kid: "one" })}.${body}.${mark}`,
    "changed claims": `${head}.${base64({ ...good, email: "eve@example.com" })}.${mark}`,
    "no email": yield* without("email"),
    "no issuer": yield* without("iss"),
    "no audience": yield* without("aud"),
    "no expiry": yield* without("exp"),
  };
});
