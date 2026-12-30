import {
  createHmac,
  createPrivateKey,
  createPublicKey,
  sign,
} from "node:crypto";

/**
 * Made up, and the same in every run. Everything that is signed with them stays
 * between our own processes.
 */

const PKCS8_ED25519 = "302e020100300506032b657004220420";
const discordKey = createPrivateKey({
  key: Buffer.from(PKCS8_ED25519 + "42".repeat(32), "hex"),
  format: "der",
  type: "pkcs8",
});
const discordPublicKey = createPublicKey(discordKey)
  .export({ format: "der", type: "spki" })
  .subarray(-32)
  .toString("hex");

const PATREON_WEBHOOK_SECRET = "webhook-secret";

export const SECRETS = {
  // The real one, which isn't a secret: other bots use other emojis.
  DISCORD_APPLICATION_ID: "1265357157176705034",
  DISCORD_TOKEN: "discord-token",
  DISCORD_PUBLIC_KEY: discordPublicKey,
  CLOUDFLARE_API_TOKEN: "cloudflare-token",
  CLAN_REVIEW_WEBHOOK_URL: "https://discord.com/api/webhooks/owner",
  PATREON_CLIENT_SECRET: "client-secret",
  PATREON_WEBHOOK_SECRET,
  PATREON_CREATOR_REFRESH_TOKEN: "creator-refresh-token",
};

/** The headers Discord sends along with a command. */
export const signLikeDiscord = (body: string, seconds: number) => ({
  "x-signature-timestamp": String(seconds),
  "x-signature-ed25519": sign(
    null,
    Buffer.from(`${seconds}${body}`),
    discordKey,
  ).toString("hex"),
});

/** The headers Patreon sends along with its news. */
export const signLikePatreon = (body: string, event: string) => ({
  "x-patreon-event": event,
  "x-patreon-signature": createHmac("md5", PATREON_WEBHOOK_SECRET)
    .update(body)
    .digest("hex"),
});
