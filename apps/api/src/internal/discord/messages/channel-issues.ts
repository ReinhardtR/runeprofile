import { DiscordMessageError } from "~/internal/discord/messages/send-cards";

/**
 * What recently went wrong posting to a channel, remembered in KV so the
 * next activities for it do not repeat the same refused request.
 *
 * - `unreachable`: the bot cannot post there at all.
 * - `no_attachments`: it can post, but not upload the cards' images.
 *
 * About a third of all posts go to channels the bot was removed from, and
 * each one would otherwise have its cards drawn first. Refused requests
 * also count towards Discord's temporary ban for a bot that keeps making
 * them (10,000 in ten minutes).
 */
export type ChannelIssue = "unreachable" | "no_attachments";

const KEY_PREFIX = "discord-channel-issue:";

/**
 * Seconds an issue is remembered, which is also the longest a server waits
 * after fixing its permissions. Activities for an unreachable channel are
 * lost meanwhile, so that one is short.
 */
const TTL_SECONDS: Record<ChannelIssue, number> = {
  unreachable: 15 * 60,
  no_attachments: 60 * 60,
};

export async function getChannelIssue(
  kv: KVNamespace,
  channelId: string,
): Promise<ChannelIssue | null> {
  return kv.get<ChannelIssue>(`${KEY_PREFIX}${channelId}`);
}

export async function rememberChannelIssue(
  kv: KVNamespace,
  channelId: string,
  issue: ChannelIssue,
): Promise<void> {
  await kv.put(`${KEY_PREFIX}${channelId}`, issue, {
    expirationTtl: TTL_SECONDS[issue],
  });
}

const UNKNOWN_CHANNEL = 10003;
const MISSING_ACCESS = 50001;
export const MISSING_PERMISSIONS = 50013;

/** Whether Discord refused because of the channel, not the message. */
export function isChannelUnreachable(error: unknown): boolean {
  return (
    error instanceof DiscordMessageError &&
    (error.code === UNKNOWN_CHANNEL ||
      error.code === MISSING_ACCESS ||
      error.code === MISSING_PERMISSIONS)
  );
}
