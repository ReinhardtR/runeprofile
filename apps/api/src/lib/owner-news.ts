import { FAKE_SIGNS, FakeSign, SupportTier } from "@runeprofile/runescape";

/**
 * A webhook in our own Discord server, for what we want to hear about. The URL
 * is a secret, unset locally. Named after the first thing it was used for.
 */
export type OwnerNewsEnv = { CLAN_REVIEW_WEBHOOK_URL?: string };

const TIER_NAMES: Record<SupportTier, string> = {
  supporter: "Supporter",
  clan: "Clan Supporter",
};

const BANS_PAGE = "https://admin.runeprofile.com/bans";

const profileUrl = (username: string) =>
  `https://runeprofile.com/${encodeURIComponent(username)}`;

/** Names are typed by others, so they can't bring links or formatting. */
const plain = (text: string) =>
  text
    .trim()
    .slice(0, 100)
    .replace(/[\\*_~`|<>[\]()#:]/g, "\\$&");

async function tellOwner(
  env: OwnerNewsEnv,
  news: { title: string; url?: string; fields: Record<string, string> },
) {
  if (!env.CLAN_REVIEW_WEBHOOK_URL) return;
  try {
    const response = await fetch(env.CLAN_REVIEW_WEBHOOK_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        // Nor do they get to ping anyone.
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: news.title,
            url: news.url,
            fields: Object.entries(news.fields).map(([name, value]) => ({
              name,
              value: plain(value),
              inline: true,
            })),
          },
        ],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Discord answered ${response.status}`);
  } catch (error) {
    // Only the message: the URL lets anyone post.
    console.error({
      event: "owner_news_failed",
      message: error instanceof Error ? error.message : "unknown",
    });
  }
}

export const announceClanReview = (
  env: OwnerNewsEnv,
  clanName: string,
  username: string,
) =>
  tellOwner(env, {
    title: "A clan page waits for approval",
    url: "https://admin.runeprofile.com/clan-pages",
    fields: { Clan: clanName, "Sent in by": username },
  });

export const announceNewMember = (
  env: OwnerNewsEnv,
  member: { name: string | null; tier: SupportTier | null },
) =>
  tellOwner(env, {
    title: "New Patreon member",
    fields: {
      Name: member.name?.trim() || "Hidden",
      Tier: member.tier ? TIER_NAMES[member.tier] : "Not known yet",
    },
  });

export const announcePatreonConnected = (
  env: OwnerNewsEnv,
  username: string,
  tier: SupportTier,
) =>
  tellOwner(env, {
    title: "Patreon connected to a profile",
    url: profileUrl(username),
    fields: { Profile: username, Tier: TIER_NAMES[tier] },
  });

/** Nothing to do, unless the player turns out to be real. */
export const announceRefusedProfile = (
  env: OwnerNewsEnv,
  username: string,
  { sign, isOnHiscores }: { sign: FakeSign; isOnHiscores: boolean },
) =>
  tellOwner(env, {
    title: "New profile refused, it looks fake",
    url: BANS_PAGE,
    fields: {
      Name: username,
      Sign: FAKE_SIGNS[sign],
      Hiscores: isOnHiscores ? "Known, with other XP" : "Unknown name",
    },
  });

export const announceAutomaticBan = (
  env: OwnerNewsEnv,
  username: string,
  sign: FakeSign,
) =>
  tellOwner(env, {
    title: "Account banned, it kept looking fake",
    url: BANS_PAGE,
    fields: { Name: username, Sign: FAKE_SIGNS[sign] },
  });
