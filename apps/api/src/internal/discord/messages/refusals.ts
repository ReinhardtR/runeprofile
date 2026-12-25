/**
 * What a channel can refuse: the bot's posts altogether, or only the
 * images of its cards.
 */
type Refusable = "posts" | "images";

/** An unbroken run of refusals, as timestamps. */
type Streak = { since: number; triedAt: number };

const HOUR_MS = 60 * 60 * 1000;

/**
 * A channel that has refused for this long is only tried now and then.
 * Until then it is tried every time, so a server that is still sorting out
 * its permissions loses nothing.
 */
const PATIENCE_MS = 24 * HOUR_MS;

/** How often a paused channel is tried, and so the longest wait once fixed. */
const RETRY_MS = HOUR_MS;

/** Forgets channels nothing was posted to for a week. */
const TTL_SECONDS = 7 * 24 * 60 * 60;

/**
 * Keeps track in KV of how long a channel has been refusing the bot.
 *
 * Losing track only costs a refused request, so KV trouble is logged and
 * never thrown. Without a KV nothing is remembered and nothing is paused.
 */
export async function trackRefusals(
  kv: KVNamespace | undefined,
  channelId: string,
) {
  const key = `discord-refusals:${channelId}`;
  const streaks: Partial<Record<Refusable, Streak>> =
    (await kv?.get<Record<Refusable, Streak>>(key, "json").catch(logError)) ??
    {};

  const save = async () => {
    const saved =
      Object.keys(streaks).length === 0
        ? kv?.delete(key)
        : kv?.put(key, JSON.stringify(streaks), { expirationTtl: TTL_SECONDS });
    await saved?.catch(logError);
  };

  return {
    isPaused(what: Refusable): boolean {
      const streak = streaks[what];
      if (!streak) return false;
      const now = Date.now();
      return (
        now - streak.since >= PATIENCE_MS && now - streak.triedAt < RETRY_MS
      );
    },

    async refused(what: Refusable): Promise<void> {
      const now = Date.now();
      const since = streaks[what]?.since;
      // Only the start matters until then, so there is nothing to write.
      if (since !== undefined && now - since < PATIENCE_MS) return;
      streaks[what] = { since: since ?? now, triedAt: now };
      await save();
    },

    async accepted(what: Refusable): Promise<void> {
      if (!streaks[what]) return;
      delete streaks[what];
      await save();
    },
  };
}

function logError(error: unknown): void {
  console.error({
    event: "discord_refusals_kv_failed",
    error_message: error instanceof Error ? error.message : String(error),
  });
}
