import type { SentPage } from "./clan-pages-api.ts";

/** Whether the page shows, and because of what. */
export const supportText = ({
  hasFreeClanPerks,
  hasPatreonClanPage,
  patreonTier,
}: SentPage): string => {
  if (hasFreeClanPerks) return "Free clan perks.";
  if (hasPatreonClanPage) return "Clan supporter on Patreon.";
  return patreonTier === "clan"
    ? "Their Patreon doesn't cover this page now, so it is hidden."
    : "No clan support right now, so the page is hidden.";
};

export const ownerText = ({
  isClanEditor,
  isInClan,
  isOwner,
}: SentPage): string | null => {
  if (!isInClan) return "Not in this clan anymore, so the page is hidden.";
  if (isOwner) return null;
  return isClanEditor
    ? "Not the owner, but has your permission."
    : "Not the owner of this clan anymore, so the page is hidden.";
};

export const otherOwnersText = ({
  isOwner,
  otherOwners,
}: SentPage): string | null =>
  otherOwners.length === 0
    ? null
    : `${isOwner ? "Also says to be the owner" : "Owner"}: ${otherOwners.join(", ")}. Check who is right before you approve.`;
