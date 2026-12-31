import { Array, Context, Effect, Layer, Redacted } from "effect";
import { SecureRandom, Signature } from "effect/crypto";
import { HttpClient, HttpClientResponse } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import type { SqlClient } from "effect/sql";
import { vi } from "vitest";

import { Database } from "@runeprofile/database";
import { Postgres } from "@runeprofile/database/testing";

import { AccessKeys } from "../access/access-keys.ts";
import { TOKEN_HEADER } from "../access/check-access.ts";
import { Login } from "../access/login.ts";
import { Api } from "../api/api.ts";
import { make } from "../main.ts";
import type { Bindings } from "../platform/env.ts";
import { Routes } from "../server/routes.ts";
import { type Outside, bindingsOf, newOutside } from "./bindings.ts";
import * as Tokens from "./tokens.ts";

export const SITE = "https://admin.example.com";

/** Answers for Cloudflare with the public half of our own keys. */
const loginWith = (keys: Tokens.Keys) =>
  Login.layerNoDeps.pipe(
    Layer.provide([
      AccessKeys.layerNoDeps.pipe(
        Layer.provide(
          Layer.succeed(
            HttpClient.HttpClient,
            HttpClient.make((request) =>
              Effect.succeed(
                HttpClientResponse.fromWeb(
                  request,
                  Response.json({ keys: [keys.publicKey] }),
                ),
              ),
            ),
          ),
        ),
      ),
      Signature.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
    ]),
  );

interface Options {
  readonly env?: {
    readonly [Name in keyof Bindings]?: Bindings[Name] | undefined;
  };
  readonly routes?: typeof Routes;
}

/** The whole worker with a real database, and the real API behind it. */
export class Worker extends Context.Service<
  Worker,
  {
    readonly outside: Outside;
    readonly keys: Tokens.Keys;
    /** Of the admin. */
    readonly token: string;
    /** Waits for the work after the answer too. */
    readonly send: (request: Request) => Effect.Effect<Response>;
    /** As the admin's own page asks. */
    readonly client: HttpApiClient.ForApi<typeof Api>;
  }
>()("runeprofile/admin/testing/Worker") {}

/** A worker of its own for a test. Tokens expire, so it needs the real clock. */
export const withWorker = <A, E>(
  test: (
    worker: Worker["Service"],
  ) => Effect.Effect<A, E, Worker | SqlClient.SqlClient>,
  { env = {}, routes = Routes }: Options = {},
) =>
  Effect.gen(function* () {
    const databaseUrl = yield* Postgres.url;
    const keys = yield* Tokens.newKeys("one");
    const token = yield* Effect.flatMap(Tokens.claims(), (claims) =>
      Tokens.sign(keys, claims),
    );
    const outside = newOutside();
    vi.stubGlobal("caches", {});
    vi.stubGlobal("fetch", async (input: RequestInfo, init?: RequestInit) => {
      const request = new Request(input, init);
      outside.requests.push(request);
      return outside.answer(request);
    });
    const { fetch } = make(
      { ...bindingsOf(outside, databaseUrl), ...env } as Bindings,
      { login: loginWith(keys), routes },
    );

    const send = Effect.fnUntraced(function* (request: Request) {
      const works = Array.empty<Promise<unknown>>();
      const response = yield* Effect.promise(() =>
        fetch(request, { waitUntil: (work) => void works.push(work) }),
      );
      yield* Effect.promise(() => Promise.all(works));
      return response;
    });

    const client = yield* HttpApiClient.makeWith(Api, {
      baseUrl: SITE,
      httpClient: HttpClient.make((request, url) =>
        Effect.gen(function* () {
          const { body, method } = request;
          const response = yield* send(
            new Request(url, {
              method,
              headers: {
                [TOKEN_HEADER]: token,
                origin: SITE,
                "content-type": "application/json",
              },
              body:
                body._tag === "Uint8Array" ? new Uint8Array(body.body) : null,
            }),
          );
          return HttpClientResponse.fromWeb(request, response);
        }),
      ),
    });

    const worker = Worker.of({ outside, keys, token, send, client });
    return yield* test(worker).pipe(
      Effect.provideService(Worker, worker),
      Effect.provide(Database.layer(Redacted.make(databaseUrl))),
    );
  }).pipe(Effect.scoped);
