import { assert } from "@effect/vitest";
import { Context, Effect, Layer, Redacted } from "effect";

import { Database } from "@runeprofile/database";
import { Postgres } from "@runeprofile/database/testing";

import { type Init, startApi } from "../recordings/testing/whole-api.ts";
import { accountIdOf } from "./rows.ts";

export interface Answer {
  readonly status: number;
  readonly headers: Headers;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly body: any;
}

/** The whole API, asked like a browser does. */
export class Api extends Context.Service<
  Api,
  {
    readonly send: (
      path: string,
      init?: RequestInit<IncomingRequestCfProperties>,
    ) => Effect.Effect<Answer>;
  }
>()("runeprofile/testing/Api") {
  static readonly layer = Layer.unwrap(
    Effect.map(Postgres.url, (url) => {
      const ask = startApi(url);
      const send = Effect.fnUntraced(function* (path: string, init?: Init) {
        const { text, ...answer } = yield* Effect.promise(() =>
          ask(path, init),
        );
        return { ...answer, body: text === "" ? null : JSON.parse(text) };
      });
      return Layer.merge(
        Layer.succeed(Api, { send }),
        Database.layer(Redacted.make(url)),
      );
    }),
  );
}

/** Keeps the cookies that it gets. */
export const newBrowser = Api.useSync((api) => {
  const cookies = new Map<string, string>();
  const ask = Effect.fnUntraced(function* (
    path: string,
    { headers, ...init }: RequestInit<IncomingRequestCfProperties> = {},
  ) {
    const answer = yield* api.send(path, {
      ...init,
      headers: {
        ...Object.fromEntries(new Headers(headers)),
        cookie: [...cookies].map((pair) => pair.join("=")).join("; "),
      },
    });
    for (const line of answer.headers.getSetCookie()) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    return answer;
  });
  return {
    cookies,
    get: (path: string) => ask(path),
    post: (path: string, body: unknown = {}, headers = {}) =>
      ask(path, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }),
    postForm: (path: string, fields: Record<string, string | File>) => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      return ask(path, { method: "POST", body });
    },
  };
});
export type Browser = Effect.Success<typeof newBrowser>;

export const linkOf = Effect.fnUntraced(function* (name: string) {
  const browser = yield* newBrowser;
  const { body } = yield* browser.post("/customize/link", {
    id: accountIdOf(name),
  });
  return new URL(body.url).hash.slice(1);
});

export const logIn = Effect.fnUntraced(function* (
  name: string,
  into?: Browser,
) {
  const browser = into ?? (yield* newBrowser);
  const token = yield* linkOf(name);
  const { status } = yield* browser.post("/customize/session", { token });
  assert.strictEqual(status, 200);
  return browser;
});

export const codeOf = ({ status, body }: Answer) => [status, body.code];
