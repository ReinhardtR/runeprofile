import {
  ByteSize,
  Context,
  Effect,
  Layer,
  Option,
  Result,
  Schema,
  Stream,
} from "effect";
import { Mac } from "effect/crypto";
import { Hex } from "effect/encoding";
import {
  HttpClient,
  type HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
  UrlParams,
} from "effect/http";
import { createHmac } from "node:crypto";

import { PatreonError } from "@runeprofile/contract/site/errors";
import type { SupportTier } from "@runeprofile/domain/perks";

import { Kv, type KvError } from "../platform/kv.ts";
import * as PatreonSettings from "./patreon-settings.ts";

const LOGIN_PAGE = "https://www.patreon.com/oauth2/authorize";
const API = "https://www.patreon.com/api/oauth2";

/** Patreon replaces this token each time we use it. */
const CREATOR_TOKEN_KEY = "patreon:creator-refresh-token";

const TIME_LIMIT = "10 seconds";
/** Ten times what a page of 500 members is. */
const MAX_ANSWER_SIZE = ByteSize.mebibytes(5);

const maybe = <S extends Schema.Top>(schema: S) =>
  Schema.optional(Schema.NullOr(schema));

const Reference = Schema.Struct({ id: Schema.String });

const Member = Schema.Struct({
  attributes: maybe(
    Schema.Struct({
      full_name: maybe(Schema.String),
      pledge_relationship_start: maybe(Schema.String),
    }),
  ),
  relationships: Schema.Struct({
    currently_entitled_tiers: Schema.Struct({ data: Schema.Array(Reference) }),
    // Null when they deleted their Patreon account.
    user: Schema.optional(Schema.Struct({ data: maybe(Reference) })),
  }),
});
interface Member extends Schema.Schema.Type<typeof Member> {}

const Identity = Schema.Struct({
  data: Schema.Struct({
    ...Reference.fields,
    relationships: maybe(
      Schema.Struct({
        memberships: maybe(Schema.Struct({ data: Schema.Array(Reference) })),
      }),
    ),
  }),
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
  data: Schema.Array(Schema.Struct({ ...Reference.fields, ...Member.fields })),
  meta: Schema.Struct({
    pagination: Schema.Struct({
      cursors: maybe(Schema.Struct({ next: maybe(Schema.String) })),
      /** Of all pages. Without it, we can't know if someone was left out. */
      total: Schema.Finite,
    }),
  }),
});

const EventBody = Schema.fromJsonString(Schema.Struct({ data: Member }));

/** Someone on Patreon, and what they support us with right now. */
export interface Patron {
  readonly userId: string;
  /** Null for a free member, and for who isn't one. */
  readonly tier: SupportTier | null;
}

export interface PatreonEvent extends Patron {
  readonly name: string | null;
  /** Never for free members. */
  readonly isNew: boolean;
  /** When they began to pay, if Patreon says so. Another one after a break. */
  readonly memberSince: string | null;
}

const tierIdsOf = (member: Member) =>
  member.relationships.currently_entitled_tiers.data.map(({ id }) => id);

class TooLarge extends Schema.TaggedError<TooLarge>()("TooLarge", {}) {}

const readText = ({ stream }: HttpClientResponse.HttpClientResponse) =>
  stream.pipe(
    Stream.limitBytes<HttpClientError.HttpClientError | TooLarge, never>(
      MAX_ANSWER_SIZE,
      () => Stream.fail(new TooLarge()),
    ),
    Stream.decodeText,
    Stream.mkString,
  );

export class Patreon extends Context.Service<
  Patreon,
  {
    readonly isSetUp: boolean;
    /** Where someone allows us to see who they are. */
    readonly loginUrl: (params: {
      readonly state: string;
      readonly redirectUri: string;
    }) => Effect.Effect<string, PatreonError>;
    /** Who came back from there with this code. */
    readonly exchangeCode: (params: {
      readonly code: string;
      readonly redirectUri: string;
    }) => Effect.Effect<Patron, PatreonError>;
    /** Whether Patreon sent this. */
    readonly isSigned: (
      body: string,
      signature: string,
    ) => Effect.Effect<boolean, PatreonError>;
    /** Null when it isn't about a membership. */
    readonly readEvent: (
      type: string,
      body: string,
    ) => Effect.Effect<PatreonEvent | null, PatreonError>;
    /**
     * Everyone there is, by the id of the user. Fails rather than leave someone
     * out, as that would take away what they pay for.
     */
    readonly allPatrons: Effect.Effect<
      ReadonlyMap<string, Patron["tier"]>,
      PatreonError | KvError
    >;
  }
>()("runeprofile/Patreon") {
  static readonly layer = Layer.effect(
    Patreon,
    Effect.gen(function* () {
      const httpClient = yield* HttpClient.HttpClient;
      const kv = yield* Kv;
      const patreonSettings = yield* PatreonSettings.make;

      /** Only our own paid tiers count, so free members get nothing. */
      const tierOf = Effect.fnUntraced(function* (
        ids: ReadonlyArray<string>,
      ): Effect.fn.Return<Patron["tier"], PatreonError> {
        const clan = yield* patreonSettings.required("PATREON_CLAN_TIER_ID");
        const supporter = yield* patreonSettings.required(
          "PATREON_SUPPORTER_TIER_ID",
        );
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
            client_id: yield* patreonSettings.required("PATREON_CLIENT_ID"),
            client_secret: yield* patreonSettings.required(
              "PATREON_CLIENT_SECRET",
            ),
          }),
        );
        return yield* ask(request, schema);
      });

      const loginUrl = Effect.fn("Patreon.loginUrl")(function* ({
        state,
        redirectUri,
      }: {
        readonly state: string;
        readonly redirectUri: string;
      }) {
        const query = UrlParams.fromInput({
          response_type: "code",
          client_id: yield* patreonSettings.required("PATREON_CLIENT_ID"),
          redirect_uri: redirectUri,
          // Who they are, and their membership to us. Not their email.
          scope: "identity",
          state,
        });
        return `${LOGIN_PAGE}?${UrlParams.toString(query)}`;
      });

      const exchangeCode = Effect.fn("Patreon.exchangeCode")(function* ({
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
        // The token isn't kept: events and the daily check take it from here.
        const { data, included = [] } = yield* ask(
          HttpClientRequest.get("/v2/identity", {
            urlParams: {
              include: "memberships,memberships.currently_entitled_tiers",
            },
          }).pipe(HttpClientRequest.bearerToken(access_token)),
          Identity,
        );
        const memberships = included.filter((one) => "relationships" in one);
        const named = data.relationships?.memberships?.data ?? [];
        // What we don't know can't take away what they have.
        if (memberships.length < named.length) {
          yield* Effect.logError("Patreon left out a membership");
          return yield* new PatreonError();
        }
        const tier = yield* tierOf(memberships.flatMap(tierIdsOf));
        return { userId: data.id, tier };
      });

      const isSigned = Effect.fn("Patreon.isSigned")(function* (
        body: string,
        signature: string,
      ) {
        const secret = yield* patreonSettings.required(
          "PATREON_WEBHOOK_SECRET",
        );
        // Patreon only has MD5, which Effect's own `Mac` doesn't.
        const expected = createHmac("md5", secret).update(body).digest();
        return Result.match(Hex.decode(signature), {
          onFailure: () => false,
          onSuccess: (bytes) => Mac.timingSafeEqual(bytes, expected),
        });
      });

      const readEvent = Effect.fn("Patreon.readEvent")(function* (
        type: string,
        body: string,
      ) {
        if (!type.startsWith("members:")) return null;
        const { data } = yield* Effect.orDie(
          Schema.decodeEffect(EventBody)(body),
        );
        const userId = data.relationships.user?.data?.id;
        if (userId === undefined) return null;
        return {
          userId,
          name: data.attributes?.full_name ?? null,
          tier:
            type === "members:delete" ? null : yield* tierOf(tierIdsOf(data)),
          // Not `members:create`, which is for free members too.
          isNew: type === "members:pledge:create",
          memberSince: data.attributes?.pledge_relationship_start ?? null,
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
          patreonSettings.required("PATREON_CREATOR_REFRESH_TOKEN"),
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

      const allPatrons = Effect.gen(function* () {
        const campaign = `/v2/campaigns/${yield* patreonSettings.required("PATREON_CAMPAIGN_ID")}`;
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
          yield* patreonSettings.required("PATREON_CLAN_TIER_ID"),
          yield* patreonSettings.required("PATREON_SUPPORTER_TIER_ID"),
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
                Option.fromNullishOr(page.meta.pagination.cursors?.next).pipe(
                  Option.filter((next) => next !== ""),
                ),
              ] as const,
          ),
        ).pipe(Stream.runCollect);

        const all = pages.flatMap(({ data }) => data);
        const totals = pages.map(({ meta }) => meta.pagination.total);
        // A member can be on two pages, when someone else joins or leaves.
        const found = new Set(all.map(({ id }) => id)).size;
        if (found < Math.max(...totals)) {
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

      return Patreon.of({
        isSetUp: patreonSettings.isSetUp,
        loginUrl,
        exchangeCode,
        isSigned,
        readEvent,
        allPatrons,
      });
    }),
  );
}
