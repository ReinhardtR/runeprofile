/**
 * Remembers in KV which channels refused the cards' images, so the next
 * activities go straight to embeds instead of drawing cards to be refused.
 *
 * Only images are remembered. A channel that refuses the bot altogether is
 * tried again every time, so posts resume the moment its permissions are
 * fixed.
 */
const KEY_PREFIX = "discord-refuses-images:";

/** How long a server waits at most for cards after allowing Attach Files. */
const TTL_SECONDS = 60 * 60;

export async function refusesImages(
  kv: KVNamespace,
  channelId: string,
): Promise<boolean> {
  return (await kv.get(`${KEY_PREFIX}${channelId}`)) !== null;
}

export async function rememberRefusesImages(
  kv: KVNamespace,
  channelId: string,
): Promise<void> {
  await kv.put(`${KEY_PREFIX}${channelId}`, "1", {
    expirationTtl: TTL_SECONDS,
  });
}
