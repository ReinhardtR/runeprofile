export const SITE = "https://runeprofile.com";

export const profileUrl = (username: string) =>
  `${SITE}/${encodeURIComponent(username)}`;

export const clanUrl = (clanName: string) =>
  `${SITE}/clan/${encodeURIComponent(clanName)}`;
