import { Config, Effect, Option, Redacted } from "effect";

import { PatreonError } from "@runeprofile/contract/site/errors";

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

export const make = Effect.gen(function* () {
  const settings = yield* Settings;

  const required = Effect.fnUntraced(function* (name: keyof typeof settings) {
    const value = settings[name];
    if (Option.isSome(value)) return Redacted.value(value.value);
    yield* Effect.logError("Patreon isn't set up", name);
    return yield* new PatreonError();
  });

  return { isSetUp: Option.isSome(settings.PATREON_CLIENT_ID), required };
});
