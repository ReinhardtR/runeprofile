import { z } from "zod";

// What a clan supporter can put on their clan's page.

/** In-game rank of the owner. Deputy owners are 125. */
export const CLAN_OWNER_RANK = 126;

/** What someone may do for their clan. Only the owner changes who is staff. */
export type ClanRole = "owner" | "staff";

/** How many staff an owner can pick. */
export const MAX_CLAN_STAFF = 20;

export type ClanClaimStatus = "pending" | "denied";

export type ClanPageStatus = "pending" | "approved" | "blocked";

/** Sizes the website makes of a picture before it is uploaded. */
export const CLAN_IMAGES = {
  logo: { width: 256, height: 256, type: "image/png" },
  banner: { width: 1184, height: 720, type: "image/jpeg" },
} as const;
export type ClanImageKind = keyof typeof CLAN_IMAGES;

/** The links, with the sites they may go to. A website can be anywhere. */
export const CLAN_LINKS = {
  discord: {
    label: "Discord",
    example: "discord.gg/yourclan",
    allowed: /^(discord\.gg\/.|discord\.com\/invite\/.)/,
  },
  website: { label: "Website", example: "yourclan.com", allowed: /./ },
  youtube: {
    label: "YouTube",
    example: "youtube.com/@yourclan",
    allowed: /^(m\.)?youtube\.com\/./,
  },
  twitch: {
    label: "Twitch",
    example: "twitch.tv/yourclan",
    allowed: /^twitch\.tv\/./,
  },
} as const;
export type ClanLinkKind = keyof typeof CLAN_LINKS;
export const CLAN_LINK_KINDS = Object.keys(CLAN_LINKS) as ClanLinkKind[];

const MAX_LINK_LENGTH = 200;

/** A full https address for what someone typed, or null when it isn't one. */
function toUrl(value: string, allowed: RegExp) {
  const withoutScheme = value.replace(/^https?:\/\//i, "");
  let url: URL;
  try {
    url = new URL(`https://${withoutScheme}`);
  } catch {
    return null;
  }
  // A login or port in an address only helps to make it look like another one.
  const isPlain = !url.username && !url.password && !url.port;
  const isSite = /\.[a-z][a-z0-9-]+$/.test(url.hostname);
  const address = url.hostname.replace(/^www\./, "") + url.pathname;
  return isPlain && isSite && allowed.test(address) ? url.href : null;
}

const link = (kind: ClanLinkKind) =>
  z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (!value) return undefined;
      const { label, example, allowed } = CLAN_LINKS[kind];
      const url = toUrl(value, allowed);
      // Checked last, because special characters get longer in an address.
      if (url && url.length <= MAX_LINK_LENGTH) return url;
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: url
          ? "This link is too long."
          : `Not a ${label} link, like ${example}.`,
      });
      return z.NEVER;
    });

export const ClanLinksSchema = z.object({
  discord: link("discord"),
  website: link("website"),
  youtube: link("youtube"),
  twitch: link("twitch"),
});
export type ClanLinks = z.output<typeof ClanLinksSchema>;
