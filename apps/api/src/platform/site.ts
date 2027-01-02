export const SITE = "https://runeprofile.com";

export const profileUrl = (username: string) =>
  `${SITE}/${encodeURIComponent(username)}`;
