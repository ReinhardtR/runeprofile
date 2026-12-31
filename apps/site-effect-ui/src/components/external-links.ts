export const DISCORD_INVITE_URL = "https://discord.com/invite/6XgBcePAfj";
export const DISCORD_BOT_INVITE_URL =
  "https://discord.com/oauth2/authorize?client_id=1265357157176705034";
export const PATREON_URL = "https://www.patreon.com/c/RuneProfile";

export const itemIconUrl = (itemId: number) =>
  `https://cdn.runeprofile.com/item/${itemId}.png`;

export const wikiUrl = (pageName: string) =>
  `https://oldschool.runescape.wiki/w/${encodeURIComponent(pageName.replaceAll(" ", "_"))}`;

export const newTab = { target: "_blank", rel: "noreferrer" } as const;
