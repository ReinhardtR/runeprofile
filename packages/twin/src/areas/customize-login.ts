import { Effect, Schema } from "effect";
import { createHash } from "node:crypto";

import { postRequest } from "../player.ts";
import type { Answer, Request } from "../side.ts";
import { Twin } from "../twin.ts";

/** The address an answer sends the player to. */
export const urlIn = ({ body }: Answer) => {
  const answer = Schema.decodeUnknownOption(
    Schema.Struct({ url: Schema.String }),
  )(body);
  return new URL(answer._tag === "Some" ? answer.value.url : "none:");
};

/** Opens the link of the plugin, so the cookie is there from now on. */
export const logIn = Effect.fnUntraced(function* (
  id: string,
  page = "profile",
) {
  const twin = yield* Twin;
  yield* twin.send("link", postRequest("/customize/link", { id, page }));
  yield* twin.send("log in", (link) =>
    postRequest("/customize/session", { token: urlIn(link).hash.slice(1) }),
  );
});

export const sha = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/** A token that is there already, so a scenario knows it. */
export const insertToken = Effect.fnUntraced(function* (
  accountId: string,
  name: string,
  { kind = "session", expiresIn = "1 day" } = {},
) {
  const twin = yield* Twin;
  const token = sha(name);
  yield* twin.arrange(
    (sql) => sql`
      insert into profile_tokens (token_hash, kind, account_id, expires_at)
      values (${sha(token)}, ${kind}, ${accountId}, twin.now() + ${expiresIn}::interval)
    `,
  );
  return token;
});

export const withCookies = (
  request: Request,
  cookies: { readonly [name: string]: string },
): Request => ({
  ...request,
  headers: {
    ...request.headers,
    cookie: Object.entries(cookies)
      .map(([name, value]) => `__Host-${name}=${value}`)
      .join("; "),
  },
});
