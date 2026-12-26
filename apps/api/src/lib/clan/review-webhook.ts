const REVIEW_URL = "https://admin.runeprofile.com/clan-pages";

/** A webhook of our own Discord server. The URL is a secret, unset locally. */
export type ReviewWebhookEnv = { CLAN_REVIEW_WEBHOOK_URL?: string };

/** Tells us in our own Discord that a clan's page waits for approval. */
export async function announceClanReview(
  env: ReviewWebhookEnv,
  clanName: string,
  username: string,
) {
  if (!env.CLAN_REVIEW_WEBHOOK_URL) return;
  try {
    const response = await fetch(env.CLAN_REVIEW_WEBHOOK_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        // Names are typed by players, so they never get to ping anyone.
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: "A clan page waits for approval",
            url: REVIEW_URL,
            fields: [
              { name: "Clan", value: clanName, inline: true },
              { name: "Sent in by", value: username, inline: true },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Discord answered ${response.status}`);
  } catch (error) {
    // Only the message: the URL lets anyone post.
    console.error({
      event: "clan_review_webhook_failed",
      message: error instanceof Error ? error.message : "unknown",
    });
  }
}
