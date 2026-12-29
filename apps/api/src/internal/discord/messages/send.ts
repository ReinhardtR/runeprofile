import type { Embed } from "discord-hono";
import { and, eq, inArray, or } from "drizzle-orm";

import {
  Database,
  discordChannelSettings,
  discordWatches,
  lower,
} from "@runeprofile/db";
import {
  AccountType,
  ActivityEvent,
  DEFAULT_CHANNEL_SETTINGS,
  type DiscordChannelSettings,
  SupporterBadge,
  parseDiscordChannelSettings,
} from "@runeprofile/runescape";

import {
  activityAltText,
  renderActivityCardPng,
  renderAvatarDataUri,
} from "~/internal/discord/cards/activity-cards";
import { createActivityEmbed } from "~/internal/discord/messages/activity-embeds";
import { trackRefusals } from "~/internal/discord/messages/refusals";
import {
  type Card,
  DiscordMessageError,
  MAX_CARDS_PER_MESSAGE,
  postEmbedsMessage,
} from "~/internal/discord/messages/send-cards";
import { filterActivities } from "~/internal/discord/watch/filter";
import { getSupporterBadge } from "~/lib/supporters/supporters";

/** What one send did, per channel - the admin resend reports it back. */
export type ActivityMessagesResult = {
  channels: {
    channelId: string;
    /** Activities left after the channel's filters. */
    activityCount: number;
    messagesSent: number;
    /** Why Discord refused the post, when it did. */
    error?: string;
  }[];
  /** Set when nothing was attempted at all. */
  skipped?: "no_activities" | "no_watching_channels";
};

/**
 * Posts a player's new activities to every channel watching them or their
 * clan, as cards or, where the channel asked for them, embeds.
 *
 * Cards are the nicer format, never the only one. An activity whose card
 * cannot be drawn takes an embed's place in the message, and a channel
 * that refuses images gets embeds: the bot's install link never asked for
 * Attach Files, so a server that does not give it to everyone refuses
 * every card.
 *
 * This runs in the request's waitUntil, which is cut off 30 seconds after
 * the response. That is plenty: 94% of batches are a single activity, and
 * the few big ones stop drawing cards after CARD_BUDGET_MS.
 */
export async function sendActivityMessages(params: {
  db: Database;
  discordToken: string;
  discordApplicationId: string;
  activities: ActivityEvent[];
  accountId: string;
  rsn: string;
  accountType?: AccountType;
  clanName: string | null;
  /** Player model store, for the card renderer. */
  bucket: R2Bucket;
  /**
   * Where channels that keep refusing the bot are remembered, to try them
   * less often. Leave out to try every channel regardless.
   */
  kv?: KVNamespace;
  /**
   * Post only to this channel. It must still be one watching the player
   * or their clan; any other channel is treated as not watching.
   */
  onlyChannelId?: string;
  /** Post every activity, whatever the channel's filters say. */
  ignoreFilters?: boolean;
}): Promise<ActivityMessagesResult> {
  const {
    db,
    discordToken,
    discordApplicationId,
    accountId,
    clanName,
    activities,
    rsn,
    accountType,
    bucket,
    kv,
    onlyChannelId,
    ignoreFilters = false,
  } = params;

  if (activities.length === 0) {
    return { channels: [], skipped: "no_activities" };
  }

  // Find channels watching this player or clan
  const condition = getWatchCondition({ accountId, clanName });
  if (!condition) {
    return { channels: [], skipped: "no_watching_channels" };
  }

  const watches = await db.query.discordWatches.findMany({
    where: onlyChannelId
      ? and(condition, eq(discordWatches.channelId, onlyChannelId))
      : condition,
  });
  if (watches.length === 0) {
    return { channels: [], skipped: "no_watching_channels" };
  }

  // Get unique channel IDs and fetch their settings; channels without a
  // settings row (or with an invalid one) use the defaults.
  const channelIds = [...new Set(watches.map((w) => w.channelId))];
  const settingsRows = await db.query.discordChannelSettings.findMany({
    where: inArray(discordChannelSettings.channelId, channelIds),
  });

  const settingsByChannel = new Map<string, DiscordChannelSettings>();
  for (const row of settingsRows) {
    const parsed = parseDiscordChannelSettings(row.settings);
    if (!parsed) {
      console.error(`Invalid channel settings for ${row.channelId}`);
      continue;
    }
    settingsByChannel.set(row.channelId, parsed);
  }

  const startedAt = Date.now();
  let messagesSent = 0;
  let cardsPosted = 0;
  let channelsFailed = 0;
  let channelsPaused = 0;
  const results: ActivityMessagesResult["channels"] = [];

  const renderCard = createCardRenderer({
    bucket,
    rsn,
    accountType,
    getBadge: () => getSupporterBadge(db, accountId),
    deadline: startedAt + CARD_BUDGET_MS,
  });

  // Send messages to all watching channels, applying per-channel filters
  await Promise.allSettled(
    channelIds.map(async (channelId) => {
      const { filters, format } =
        settingsByChannel.get(channelId) ?? DEFAULT_CHANNEL_SETTINGS;
      const allowedActivities = ignoreFilters
        ? activities
        : filterActivities(activities, filters);
      const result: ActivityMessagesResult["channels"][number] = {
        channelId,
        activityCount: allowedActivities.length,
        messagesSent: 0,
      };
      results.push(result);

      if (allowedActivities.length === 0) return;

      // Nothing caps how many events one sync can produce, and a player
      // returning after months is a backlog, not a set of moments worth
      // announcing - so a huge batch is dropped rather than posted.
      if (allowedActivities.length > MAX_ACTIVITIES) {
        console.log({
          event: "discord_activity_messages_skipped",
          reason: "too_many_activities",
          channel_id: channelId,
          activity_count: allowedActivities.length,
        });
        return;
      }

      const refusals = await trackRefusals(kv, channelId);
      if (refusals.isPaused("posts")) {
        channelsPaused++;
        return;
      }

      try {
        let useCards = format === "cards" && !refusals.isPaused("images");

        // One message's worth at a time, and each message's cards drawn
        // only once the one before it is out, so a batch that gets cut off
        // still posted its first messages.
        for (let i = 0; i < allowedActivities.length; i += PER_MESSAGE) {
          const batch = allowedActivities.slice(i, i + PER_MESSAGE);
          const embeds = batch.map((activity, j) =>
            createActivityEmbed({
              activity,
              discordApplicationId,
              rsn,
              accountType,
              index: i + j,
            }),
          );
          const post = (content: (Card | Embed)[]) =>
            postEmbedsMessage({
              token: discordToken,
              channelId,
              embeds: content,
            });

          const cards = useCards
            ? await Promise.all(batch.map(renderCard))
            : batch.map(() => null);
          const cardCount = cards.filter((card) => card != null).length;

          try {
            await post(cards.map((card, j) => card ?? embeds[j]!));
            cardsPosted += cardCount;
            if (cardCount > 0) refusals.accepted("images");
          } catch (error) {
            if (cardCount === 0 || !mayAcceptEmbedsInstead(error)) throw error;
            await post(embeds);
            if (error.code === MISSING_PERMISSIONS) {
              useCards = false;
              refusals.refused("images");
            }
          }
          messagesSent++;
          result.messagesSent++;
          refusals.accepted("posts");
        }
      } catch (error) {
        channelsFailed++;
        result.error = error instanceof Error ? error.message : String(error);
        console.error({
          event: "discord_activity_message_failed",
          channel_id: channelId,
          rsn,
          ...describeError(error),
        });
        if (isChannelRefusal(error)) refusals.refused("posts");
      }
      await refusals.save();
    }),
  );

  console.log({
    event: "discord_activity_messages_sent",
    channel_count: channelIds.length,
    channels_failed: channelsFailed,
    channels_paused: channelsPaused,
    activity_count: activities.length,
    messages_sent: messagesSent,
    cards_posted: cardsPosted,
    ...renderCard.stats(),
    duration_ms: Date.now() - startedAt,
  });

  return { channels: results };
}

// Discord's error codes for a channel the bot cannot post to. The last one
// is also what it answers when only Attach Files is missing.
const UNKNOWN_CHANNEL = 10003;
const MISSING_ACCESS = 50001;
const MISSING_PERMISSIONS = 50013;

/** Whether Discord refused because of the channel, not the message. */
function isChannelRefusal(error: unknown): boolean {
  return (
    error instanceof DiscordMessageError &&
    (error.code === UNKNOWN_CHANNEL ||
      error.code === MISSING_ACCESS ||
      error.code === MISSING_PERMISSIONS)
  );
}

/** Whether what Discord refused could be the images rather than the post. */
function mayAcceptEmbedsInstead(error: unknown): error is DiscordMessageError {
  return (
    error instanceof DiscordMessageError &&
    (error.code === MISSING_PERMISSIONS ||
      error.status === 400 ||
      error.status === 413)
  );
}

/** Discord takes at most ten embeds, or ten attachments, per message. */
const PER_MESSAGE = MAX_CARDS_PER_MESSAGE;

/**
 * An error as log fields. Handing an Error itself to console.error keeps
 * only its stack in Workers Logs, which dropped the message and with it
 * the one line that said why Discord refused a post.
 */
function describeError(error: unknown): Record<string, unknown> {
  if (error instanceof DiscordMessageError) {
    return {
      error_name: error.name,
      discord_status: error.status,
      discord_code: error.code,
      discord_body: error.body,
    };
  }
  if (error instanceof Error) {
    return {
      error_name: error.name,
      error_message: error.message,
      error_stack: error.stack,
    };
  }
  return { error_message: String(error) };
}

/**
 * Above this many activities for one channel, none are posted. Roomy
 * enough for an ordinary sync - a level up in every skill plus a few drops.
 */
const MAX_ACTIVITIES = 50;

/**
 * How long one batch may spend on cards. Activities not drawn by then go
 * out as embeds, which leaves the rest of the 30 seconds for posting them
 * and for waiting out a rate limit.
 *
 * A Worker's clock stands still while it computes, so this is only
 * noticed at the next download or post: up to one message late.
 */
const CARD_BUDGET_MS = 15_000;

/**
 * Makes a card renderer for one player's batch of activities.
 *
 * Renders lazily and memoises, so an activity every channel filters out is
 * never drawn, and one that several channels want is drawn once. The
 * player's portrait is shared by all of them. Promises are cached rather
 * than results, because channels are served concurrently and would
 * otherwise each start the same render.
 *
 * Cards are drawn one at a time, however many channels are asking. Each
 * render holds a full satori tree and resvg canvas, and wasm memory only
 * ever grows to the peak - drawing a batch at once is what ran the Worker
 * out of memory.
 *
 * A card that fails resolves to null: a missing model or a bad export
 * should cost a nicer image, not the player's activity feed. So does one
 * whose turn comes after the deadline.
 */
function createCardRenderer(params: {
  bucket: R2Bucket;
  rsn: string;
  accountType?: AccountType;
  getBadge: () => Promise<SupporterBadge | undefined>;
  /** When to stop drawing, as a timestamp. */
  deadline: number;
}): ((activity: ActivityEvent) => Promise<Card | null>) & {
  stats: () => Record<string, number>;
} {
  const { bucket, rsn, accountType, getBadge, deadline } = params;
  let badge: Promise<SupporterBadge | undefined> | null = null;
  let portrait: Promise<string> | null = null;
  const cards = new Map<ActivityEvent, Promise<Card | null>>();
  let queue: Promise<unknown> = Promise.resolve();
  let rendered = 0;
  let failed = 0;
  let outOfTime = 0;
  let renderMs = 0;

  const render = async (activity: ActivityEvent): Promise<Card> => {
    const startedAt = Date.now();
    try {
      portrait ??= renderAvatarDataUri(bucket, rsn);
      badge ??= getBadge();
      return {
        file: await renderActivityCardPng({
          activity,
          rsn,
          accountType,
          badge: await badge,
          avatarDataUri: await portrait,
        }),
        alt: activityAltText(activity, rsn),
      };
    } finally {
      renderMs += Date.now() - startedAt;
    }
  };

  const renderer = (activity: ActivityEvent) => {
    let card = cards.get(activity);
    if (!card) {
      const next = queue.then(() =>
        Date.now() < deadline ? render(activity) : null,
      );
      queue = next.catch(() => {});
      card = next.then(
        (result) => {
          if (result) rendered++;
          else outOfTime++;
          return result;
        },
        (error: unknown) => {
          failed++;
          console.error({
            event: "discord_activity_card_render_failed",
            rsn,
            activity_type: activity.type,
            ...describeError(error),
          });
          return null;
        },
      );
      cards.set(activity, card);
    }
    return card;
  };

  return Object.assign(renderer, {
    stats: () => ({
      cards_rendered: rendered,
      cards_failed: failed,
      cards_out_of_time: outOfTime,
      render_ms: renderMs,
    }),
  });
}

export function getWatchCondition(params: {
  accountId?: string;
  clanName: string | null;
}) {
  const { accountId, clanName } = params;
  const conditions = [];

  if (accountId) {
    conditions.push(
      and(
        eq(discordWatches.targetType, "player"),
        eq(discordWatches.targetId, accountId),
      ),
    );
  }

  if (clanName) {
    conditions.push(
      and(
        eq(discordWatches.targetType, "clan"),
        eq(lower(discordWatches.targetId), clanName.toLowerCase()),
      ),
    );
  }

  if (conditions.length === 0) {
    return null;
  }

  return or(...conditions);
}
