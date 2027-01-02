import { Effect } from "effect";
import { HttpServerRequest } from "effect/http";

import { Forbidden } from "./forbidden.ts";
import { isFromThisSite } from "./is-from-this-site.ts";
import { Login } from "./login.ts";

export const TOKEN_HEADER = "cf-access-jwt-assertion";

/** Whether this request may do anything at all. */
export const checkAccess = Effect.gen(function* () {
  const login = yield* Login;
  const request = yield* HttpServerRequest.HttpServerRequest;
  if (!isFromThisSite(request)) return yield* new Forbidden();
  yield* login.verify(request.headers[TOKEN_HEADER]);
});
