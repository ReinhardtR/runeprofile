import {
  ByteSize,
  Clock,
  Config,
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  Redacted,
  Result,
  Schema,
  Stream,
} from "effect";
import { Mac } from "effect/crypto";
import { Base64, Hex } from "effect/encoding";
import {
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
  UrlParams,
} from "effect/http";
import { createHmac } from "node:crypto";

import {
  PatreonError,
  PatreonStateMismatch,
} from "@runeprofile/contract/site/errors";
import type { SupportTier } from "@runeprofile/domain/perks";

import { Kv, type KvError } from "../platform/kv.ts";

const LOGIN_PAGE = "https://www.patreon.com/oauth2/authorize";
const API = "https://www.patreon.com/api/oauth2";

/** Patreon replaces this token each time we use it. */
const CREATOR_TOKEN_KEY = "patreon:creator-refresh-token";

const TIME_LIMIT = "10 seconds";
/** Ten times what a page of 500 members is. */
const MAX_ANSWER_SIZE = Number(ByteSize.mebibytes(5));

/** Not there on your own computer. Empty is as good as not there. */
const setting = (name: string) =>
  Config.Redacted(name).pipe(
    Config.option,
    Config.map(Option.filter((value) => Redacted.value(value) !== "")),
  );

const Settings = Config.all({
  PATREON_CLIENT_ID: setting("PATREON_CLIENT_ID"),
  PATREON_CLIENT_SECRET: setting("PATREON_CLIENT_SECRET"),
  PATREON_WEBHOOK_SECRET: setting("PATREON_WEBHOOK_SECRET"),
  PATREON_CAMPAIGN_ID: setting("PATREON_CAMPAIGN_ID"),
  PATREON_SUPPORTER_TIER_ID: setting("PATREON_SUPPORTER_TIER_ID"),
  PATREON_CLAN_TIER_ID: setting("PATREON_CLAN_TIER_ID"),
  /** Only the first one. The latest is in KV. */
  PATREON_CREATOR_REFRESH_TOKEN: setting("PATREON_CREATOR_REFRESH_TOKEN"),
});

const maybe = <S extends Schema.Top>(schema: S) =>
  Schema.optional(Schema.NullOr(schema));

const Reference = Schema.Struct({ id: Schema.String });

const Member = Schema.Struct({
  attributes: maybe(Schema.Struct({ full_name: maybe(Schema.String) })),
  relationships: Schema.Struct({
    currently_entitled_tiers: Schema.Struct({ data: Schema.Array(Reference) }),
    // Null when they deleted their Patreon account.
    user: Schema.optional(Schema.Struct({ data: maybe(Reference) })),
  }),
});
interface Member extends Schema.Schema.Type<typeof Member> {}

const Identity = Schema.Struct({
  data: Reference,
  included: Schema.optional(
    Schema.Array(
      Schema.Union([
        Schema.Struct({ type: Schema.Literal("member"), ...Member.fields }),
        // Or one that we can't read.
        Schema.Struct({ type: Schema.String }),
      ]),
    ),
  ),
});

const Campaign = Schema.Struct({
  data: Schema.Struct({
    relationships: Schema.Struct({
      tiers: Schema.Struct({ data: Schema.Array(Reference) }),
    }),
  }),
});

const Members = Schema.Struct({
  data: Schema.Array(Member),
  meta: Schema.optional(
    Schema.Struct({
      pagination: Schema.Struct({
        cursors: maybe(Schema.Struct({ next: maybe(Schema.String) })),
        total: Schema.optional(Schema.Finite),
      }),
    }),
  ),
});

const News = Schema.fromJsonString(Schema.Struct({ data: Member }));

/** Someone on Patreon, and what they support us with right now. */
export interface Patron {
  readonly userId: string;
  /** Null for a free member, and for who isn't one. */
  readonly tier: SupportTier | null;
}

export interface PatronNews extends Patron {
  readonly name: string | null;
  /** Never for free members. */
  readonly isNew: boolean;
}

interface Choice {
  readonly userId: string;
  readonly sessionHash: string;
}

export const CHOICE_LIFETIME = Duration.minutes(15);

const tierIdsOf = (member: Member) =>
  member.relationships.currently_entitled_tiers.data.map(({ id }) => id);

class TooLarge extends Schema.TaggedError<TooLarge>()("TooLarge", {}) {}

const readText = Effect.fnUntraced(function* (
  response: HttpClientResponse.HttpClientResponse,
) {
  let size = 0;
  const bytes = yield* response.stream.pipe(
    Stream.tap((chunk) =>
      (size += chunk.byteLength) > MAX_ANSWER_SIZE
        ? Effect.fail(new TooLarge())
        : Effect.void,
    ),
    Stream.mkUint8Array,
  );
  return new TextDecoder().decode(bytes);
});

export class Patreon extends Context.Service<
  Patreon,
  {
    readonly isSetUp: boolean;
    /** Where someone allows us to see who they are. */
    readonly loginPage: (params: {
      readonly state: string;
      readonly redirectUri: string;
    }) => Effect.Effect<string, PatreonError>;
    /** Who came back from there with this code. */
    readonly whoIs: (params: {
      readonly code: string;
      readonly redirectUri: string;
    }) => Effect.Effect<Patron, PatreonError>;
    /** Whether Patreon sent this. */
    readonly isSigned: (
      body: string,
      signature: string,
    ) => Effect.Effect<boolean, PatreonError>;
    /** Null when it isn't about a membership. */
    readonly readNews: (
      event: string,
      body: string,
    ) => Effect.Effect<PatronNews | null, PatreonError>;
    /**
     * Everyone there is, by the id of the user. Fails rather than leave someone
     * out, as that would take away what they pay for.
     */
    readonly members: Effect.Effect<
      ReadonlyMap<string, Patron["tier"]>,
      PatreonError | KvError
    >;
    /**
     * For a cookie: that this session may choose which profile a Patreon leaves.
     * Signed, so nobody can make one for the Patreon of someone else.
     */
    readonly allowChoice: (
      choice: Choice,
    ) => Effect.Effect<string, PatreonError>;
    /** The id of the user, for 15 minutes. */
    readonly readChoice: (
      text: string,
      sessionHash: string,
    ) => Effect.Effect<string, PatreonStateMismatch | PatreonError>;
  }
>()("runeprofile/Patreon") {
  static readonly layer = Layer.effect(
    Patreon,
    Effect.gen(function* () {
      const httpClient = yield* HttpClient.HttpClient;
      const mac = yield* Mac.Mac;
      const kv = yield* Kv;
      const settings = yield* Settings;

      const required = Effect.fnUntraced(function* (
        name: keyof typeof settings,
      ) {
        const value = settings[name];
        if (Option.isSome(value)) return Redacted.value(value.value);
        yield* Effect.logError("Patreon isn't set up", name);
        return yield* new PatreonError();
      });

      /** Only our own paid tiers count, so free members get nothing. */
      const tierOf = Effect.fnUntraced(function* (
        ids: ReadonlyArray<string>,
      ): Effect.fn.Return<Patron["tier"], PatreonError> {
        const clan = yield* required("PATREON_CLAN_TIER_ID");
        const supporter = yield* required("PATREON_SUPPORTER_TIER_ID");
        if (ids.includes(clan)) return "clan";
        return ids.includes(supporter) ? "supporter" : null;
      });

      const ask = <A, I>(
        request: HttpClientRequest.HttpClientRequest,
        schema: Schema.Codec<A, I>,
      ) =>
        request.pipe(
          HttpClientRequest.prependUrl(API),
          HttpClientRequest.setHeader("User-Agent", "RuneProfile"),
          httpClient.execute,
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.flatMap(readText),
          Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(schema))),
          Effect.timeout(TIME_LIMIT),
          // Not the error: it can have the answer, with someone's tokens in it.
          Effect.tapError((error) =>
            Effect.logError("Asking Patreon failed", {
              path: request.url,
              why:
                error._tag === "HttpClientError"
                  ? error.reason._tag
                  : error._tag,
              status:
                error._tag === "HttpClientError"
                  ? error.response?.status
                  : undefined,
            }),
          ),
          Effect.mapError(() => new PatreonError()),
        );

      const askForTokens = Effect.fnUntraced(function* <A, I>(
        params: { readonly [name: string]: string },
        schema: Schema.Codec<A, I>,
      ) {
        const request = HttpClientRequest.post("/token").pipe(
          HttpClientRequest.bodyUrlParams({
            ...params,
            client_id: yield* required("PATREON_CLIENT_ID"),
            client_secret: yield* required("PATREON_CLIENT_SECRET"),
          }),
        );
        return yield* ask(request, schema);
      });

      const loginPage = Effect.fn("Patreon.loginPage")(function* ({
        state,
        redirectUri,
      }: {
        readonly state: string;
        readonly redirectUri: string;
      }) {
        const query = UrlParams.fromInput({
          response_type: "code",
          client_id: yield* required("PATREON_CLIENT_ID"),
          redirect_uri: redirectUri,
          // Who they are, and their membership to us. Not their email.
          scope: "identity",
          state,
        });
        return `${LOGIN_PAGE}?${UrlParams.toString(query)}`;
      });

      const whoIs = Effect.fn("Patreon.whoIs")(function* ({
        code,
        redirectUri,
      }: {
        readonly code: string;
        readonly redirectUri: string;
      }) {
        const { access_token } = yield* askForTokens(
          {
            grant_type: "authorization_code",
            code,
            redirect_uri: redirectUri,
          },
          Schema.Struct({ access_token: Schema.String }),
        );
        // The token isn't kept: news and the daily check take it from here.
        const { data, included = [] } = yield* ask(
          HttpClientRequest.get("/v2/identity", {
            urlParams: {
              include: "memberships,memberships.currently_entitled_tiers",
            },
          }).pipe(HttpClientRequest.bearerToken(access_token)),
          Identity,
        );
        const tier = yield* tierOf(
          included.flatMap((one) =>
            "relationships" in one ? tierIdsOf(one) : [],
          ),
        );
        return { userId: data.id, tier };
      });

      const isSigned = Effect.fn("Patreon.isSigned")(function* (
        body: string,
        signature: string,
      ) {
        const secret = yield* required("PATREON_WEBHOOK_SECRET");
        // Patreon only has MD5, which Effect's own `Mac` doesn't.
        const expected = createHmac("md5", secret).update(body).digest();
        return Result.match(Hex.decode(signature), {
          onFailure: () => false,
          onSuccess: (bytes) => Mac.timingSafeEqual(bytes, expected),
        });
      });

      const readNews = Effect.fn("Patreon.readNews")(function* (
        event: string,
        body: string,
      ) {
        if (!event.startsWith("members:")) return null;
        const { data } = yield* Effect.orDie(Schema.decodeEffect(News)(body));
        const userId = data.relationships.user?.data?.id;
        if (userId === undefined) return null;
        return {
          userId,
          name: data.attributes?.full_name ?? null,
          tier:
            event === "members:delete" ? null : yield* tierOf(tierIdsOf(data)),
          // Not `members:create`, which is for free members too.
          isNew: event === "members:pledge:create",
        };
      });

      const creatorToken = Effect.gen(function* () {
        const refresh = (refreshToken: string) =>
          askForTokens(
            { grant_type: "refresh_token", refresh_token: refreshToken },
            Schema.Struct({
              access_token: Schema.String,
              refresh_token: Schema.String,
            }),
          );
        const useFirst = Effect.flatMap(
          required("PATREON_CREATOR_REFRESH_TOKEN"),
          refresh,
        );
        const latest = yield* kv.getText(CREATOR_TOKEN_KEY);
        // When the latest is refused, setting a new secret has to be enough.
        const tokens = yield* Option.match(latest, {
          onNone: () => useFirst,
          onSome: (token) => Effect.catch(refresh(token), () => useFirst),
        });
        // The one before it doesn't work anymore, so this can't get lost.
        yield* Effect.retry(
          kv.putText(CREATOR_TOKEN_KEY, tokens.refresh_token),
          { times: 2 },
        );
        return tokens.access_token;
      });

      const members = Effect.gen(function* () {
        const campaign = `/v2/campaigns/${yield* required("PATREON_CAMPAIGN_ID")}`;
        const withToken = HttpClientRequest.bearerToken(yield* creatorToken);

        const { data } = yield* ask(
          withToken(
            HttpClientRequest.get(campaign, {
              urlParams: { include: "tiers" },
            }),
          ),
          Campaign,
        );
        const existing = data.relationships.tiers.data.map(({ id }) => id);
        const ours = [
          yield* required("PATREON_CLAN_TIER_ID"),
          yield* required("PATREON_SUPPORTER_TIER_ID"),
        ];
        if (!ours.every((id) => existing.includes(id))) {
          yield* Effect.logError("Patreon doesn't know our tiers");
          return yield* new PatreonError();
        }

        const pages = yield* Stream.paginate("", (cursor) =>
          Effect.map(
            ask(
              withToken(
                HttpClientRequest.get(`${campaign}/members`, {
                  urlParams: {
                    include: "currently_entitled_tiers,user",
                    "page[count]": "500",
                    ...(cursor !== "" && { "page[cursor]": cursor }),
                  },
                }),
              ),
              Members,
            ),
            (page) =>
              [
                [page],
                Option.fromNullishOr(page.meta?.pagination.cursors?.next).pipe(
                  Option.filter((next) => next !== ""),
                ),
              ] as const,
          ),
        ).pipe(Stream.runCollect);

        const all = pages.flatMap(({ data }) => data);
        const total = pages.reduce(
          (known, { meta }) => meta?.pagination.total ?? known,
          0,
        );
        if (all.length < total) {
          yield* Effect.logError("Patreon left out members");
          return yield* new PatreonError();
        }

        const tiers = new Map<string, Patron["tier"]>();
        for (const member of all) {
          const userId = member.relationships.user?.data?.id;
          if (userId !== undefined) {
            tiers.set(userId, yield* tierOf(tierIdsOf(member)));
          }
        }
        return tiers;
      });

      const signingKey = Effect.flatMap(
        required("PATREON_CLIENT_SECRET"),
        (secret) =>
          Effect.orDie(
            Mac.key(Mac.hmacSha256, new TextEncoder().encode(secret)),
          ),
      );

      const allowChoice = Effect.fn("Patreon.allowChoice")(function* ({
        userId,
        sessionHash,
      }: Choice) {
        const expiresAt =
          (yield* Clock.currentTimeMillis) + Duration.toMillis(CHOICE_LIFETIME);
        const choice = [userId, sessionHash, expiresAt].join(".");
        const signature = yield* Effect.orDie(
          mac.sign(yield* signingKey, new TextEncoder().encode(choice)),
        );
        return `${choice}.${Base64.encode(signature)}`;
      });

      const readChoice = Effect.fn("Patreon.readChoice")(function* (
        text: string,
        sessionHash: string,
      ) {
        const key = yield* signingKey;
        const end = text.lastIndexOf(".");
        const choice = text.slice(0, end);
        const signature = Base64.decode(text.slice(end + 1));
        const isOurs =
          Result.isSuccess(signature) &&
          (yield* Effect.orDie(
            mac.verify(
              key,
              signature.success,
              new TextEncoder().encode(choice),
            ),
          ));
        const [userId = "", session, expiresAt] = choice.split(".");
        const isValid =
          isOurs &&
          session === sessionHash &&
          Number(expiresAt) > (yield* Clock.currentTimeMillis);
        return isValid ? userId : yield* new PatreonStateMismatch();
      });

      return Patreon.of({
        isSetUp: Option.isSome(settings.PATREON_CLIENT_ID),
        loginPage,
        whoIs,
        isSigned,
        readNews,
        members,
        allowChoice,
        readChoice,
      });
    }),
  );
}
