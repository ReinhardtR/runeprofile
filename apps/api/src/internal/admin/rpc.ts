import { WorkerEntrypoint } from "cloudflare:workers";
import { and, asc, eq, inArray } from "drizzle-orm";

import {
  accounts,
  activities,
  drizzle,
  refusedProfiles,
} from "@runeprofile/db";
import {
  AccountTypes,
  ActivityEventSchema,
  BAN_REASONS,
  type BanReason,
} from "@runeprofile/runescape";

import {
  type ActivityMessagesResult,
  getWatchCondition,
  sendActivityMessages,
} from "~/internal/discord/messages/send";
import { banAccount } from "~/lib/bans/bans";
import { purgeOgImage } from "~/lib/og-cache";

/**
 * Most channels named per listing. Each name is a Discord request on the
 * production bot's token, which shares its rate limit with live posts.
 */
const MAX_NAMED_CHANNELS = 25;

/** Most activities one resend may post - a couple of messages' worth. */
const MAX_RESEND_ACTIVITIES = 25;

export type ResendChannel = {
  channelId: string;
  /** Whether the channel watches the player directly or their clan. */
  via: ("player" | "clan")[];
  channelName: string | null;
  guildName: string | null;
};

export type ResendResult = ActivityMessagesResult & {
  /** Selected activities that were not this account's, or not valid. */
  activitiesNotFound: number;
};

/**
 * Admin-only operations, called by the admin worker over a service binding.
 *
 * This is a named entrypoint, not a route on the API's fetch handler: it
 * has no URL, so only a worker in this Cloudflare account that binds to it
 * explicitly can call it. The admin app authenticates its own caller
 * (Cloudflare Access + requireAdmin) before it gets here.
 *
 * Inputs are IDs only, except why someone is banned, which only the admin
 * sees. The activities, the player and the channel's watch all come from the
 * database, so a caller cannot post arbitrary content or point the bot at a
 * channel that is not watching the player.
 */
export class AdminRpc extends WorkerEntrypoint<Env> {
  /** Channels that receive the account's activities, with their names. */
  async listResendChannels(accountId: string): Promise<ResendChannel[]> {
    const db = drizzle(this.env.HYPERDRIVE);
    const account = await db.query.accounts.findFirst({
      where: eq(accounts.id, accountId),
      columns: { clanName: true },
    });
    if (!account) throw new Error("Account not found.");

    const condition = getWatchCondition({
      accountId,
      clanName: account.clanName,
    });
    if (!condition) return [];

    const watches = await db.query.discordWatches.findMany({
      where: condition,
    });

    const byChannel = new Map<string, ResendChannel>();
    for (const watch of watches) {
      const channel = byChannel.get(watch.channelId) ?? {
        channelId: watch.channelId,
        via: [],
        channelName: null,
        guildName: null,
      };
      if (!channel.via.includes(watch.targetType)) {
        channel.via.push(watch.targetType);
      }
      byChannel.set(watch.channelId, channel);
    }

    // Names are only for picking the right channel; a channel the bot can
    // no longer see still lists, by ID.
    const guildNames = new Map<string, Promise<string | null>>();
    const channels = [...byChannel.values()];
    // One at a time, and only the first few, to stay well clear of the
    // bot's rate limit; the rest list by ID.
    for (const channel of channels.slice(0, MAX_NAMED_CHANNELS)) {
      const info = await this.discordGet<{
        name?: string;
        guild_id?: string;
      }>(`/channels/${channel.channelId}`);
      channel.channelName = info?.name ?? null;
      if (info?.guild_id) {
        let guildName = guildNames.get(info.guild_id);
        if (!guildName) {
          guildName = this.discordGet<{ name?: string }>(
            `/guilds/${info.guild_id}`,
          ).then((guild) => guild?.name ?? null);
          guildNames.set(info.guild_id, guildName);
        }
        channel.guildName = await guildName;
      }
    }

    return channels;
  }

  /**
   * Posts stored activities to one channel again, through the same send
   * path a profile sync uses.
   */
  async resendActivities(params: {
    accountId: string;
    activityIds: string[];
    channelId: string;
    ignoreFilters: boolean;
  }): Promise<ResendResult> {
    const { accountId, channelId, ignoreFilters } = params;
    const activityIds = [...new Set(params.activityIds)];
    if (activityIds.length === 0) throw new Error("No activities selected.");
    if (activityIds.length > MAX_RESEND_ACTIVITIES) {
      throw new Error(
        `Select at most ${MAX_RESEND_ACTIVITIES} activities per resend.`,
      );
    }

    const db = drizzle(this.env.HYPERDRIVE);
    const account = await db.query.accounts.findFirst({
      where: eq(accounts.id, accountId),
      columns: { username: true, accountType: true, clanName: true },
    });
    if (!account) throw new Error("Account not found.");

    // Scoped to the account, so another player's activity ID matches nothing.
    const rows = await db
      .select({ type: activities.type, data: activities.data })
      .from(activities)
      .where(
        and(
          eq(activities.accountId, accountId),
          inArray(activities.id, activityIds),
        ),
      )
      // One sync saves its activities with the same createdAt; the id
      // keeps their order stable.
      .orderBy(asc(activities.createdAt), asc(activities.id));

    const events = rows.flatMap((row) => {
      const parsed = ActivityEventSchema.safeParse(row);
      return parsed.success ? [parsed.data] : [];
    });
    if (events.length === 0) {
      throw new Error("None of the selected activities could be resent.");
    }

    const result = await sendActivityMessages({
      db,
      discordToken: this.env.DISCORD_TOKEN,
      discordApplicationId: this.env.DISCORD_APPLICATION_ID,
      activities: events,
      accountId,
      rsn: account.username,
      accountType: AccountTypes[account.accountType],
      clanName: account.clanName,
      bucket: this.env.BUCKET,
      onlyChannelId: channelId,
      ignoreFilters,
    });

    console.log({
      event: "discord_activity_resend",
      rsn: account.username,
      channel_id: channelId,
      ignore_filters: ignoreFilters,
      activity_count: events.length,
      messages_sent: result.channels.reduce((n, c) => n + c.messagesSent, 0),
      skipped: result.skipped,
      error: result.channels.find((c) => c.error)?.error,
    });

    return {
      ...result,
      activitiesNotFound: activityIds.length - events.length,
    };
  }

  /** Refuses the account and hides its profile, or deletes it as well. */
  async banAccount(params: {
    accountId: string;
    reason: BanReason;
    note: string | null;
    deletesProfile: boolean;
  }): Promise<void> {
    if (!Object.hasOwn(BAN_REASONS, params.reason)) {
      throw new Error("Unknown reason.");
    }
    const db = drizzle(this.env.HYPERDRIVE);
    const refused = await db.query.refusedProfiles.findFirst({
      where: eq(refusedProfiles.accountId, params.accountId),
      columns: { username: true },
    });
    const { username } = await banAccount(this.env, db, {
      ...params,
      username: refused?.username,
    });
    await purgeOgImage(this.env, username);
  }

  private async discordGet<T>(path: string): Promise<T | null> {
    const res = await fetch(`https://discord.com/api/v10${path}`, {
      headers: { Authorization: `Bot ${this.env.DISCORD_TOKEN}` },
    });
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    return (await res.json()) as T;
  }
}
