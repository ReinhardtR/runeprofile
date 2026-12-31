import { Schema } from "effect";

const isFilled = Schema.makeFilter<string>(
  (value) => value !== "" && !value.includes("REPLACE"),
);
const Filled = Schema.String.check(isFilled);

/** Compared without case, and then the sign for kelvin would be a k too. */
export const Email = Schema.String.check(Schema.isPattern(/^[!-~]+@[!-~]+$/));

/** What the login needs to know. Without all of it, nobody gets in. */
export const AccessConfig = Schema.Struct({
  ACCESS_TEAM_DOMAIN: Filled.check(
    Schema.isPattern(/^[a-z0-9-]+\.cloudflareaccess\.com$/),
  ),
  ACCESS_APP_AUD: Filled,
  ADMIN_EMAIL: Email.check(isFilled),
});
