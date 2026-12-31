import { Schema } from "effect";

const Filled = Schema.NonEmptyString.check(
  Schema.makeFilter((value) => !value.includes("REPLACE")),
);

/** What the login needs to know. Without all of it, nobody gets in. */
export const AccessConfig = Schema.Struct({
  ACCESS_TEAM_DOMAIN: Filled.check(
    Schema.isPattern(/^[a-z0-9-]+\.cloudflareaccess\.com$/),
  ),
  ACCESS_APP_AUD: Filled,
  ADMIN_EMAIL: Filled.check(Schema.isIncluding("@")),
});
