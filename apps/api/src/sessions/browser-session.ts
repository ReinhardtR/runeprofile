import { Effect } from "effect";
import { HttpServerRequest } from "effect/http";

import { NotLoggedIn, OtherProfile } from "@runeprofile/contract/site/errors";

import { addAccountToLog } from "../platform/request-log.ts";
import { Sessions } from "./sessions.ts";

export const COOKIE = "__Host-session";

export const readCookie = (name: string) =>
  HttpServerRequest.HttpServerRequest.useSync(
    ({ cookies }) => cookies[name] ?? "",
  );

export const make = Effect.gen(function* () {
  const sessions = yield* Sessions;

  /** The one profile that this browser may change. */
  const find = Effect.gen(function* () {
    const token = yield* readCookie(COOKIE);
    if (token === "") return yield* new NotLoggedIn();
    return yield* Effect.tap(sessions.get(token), ({ accountId }) =>
      addAccountToLog(accountId),
    );
  });

  /** For changes, by a tab that says which profile it shows. */
  const findFor = Effect.fnUntraced(function* (username: string) {
    const session = yield* find;
    if (session.username !== username) return yield* new OtherProfile();
    return session;
  });

  return { find, findFor };
});
