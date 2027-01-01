import { Predicate, Struct } from "effect";

import { knownAs } from "../accounts/known-as.ts";
import type { SentPage } from "./clan-pages-api.ts";

/** Whether the page shows, and because of what. */
export const supportText = ({ sponsor }: SentPage): string => {
  if (sponsor === null) return "Nobody pays for it, so the page is hidden.";
  const name = knownAs(sponsor);
  if (sponsor.bannedName !== null) {
    return `${name} is banned, so the page is hidden.`;
  }
  if (!sponsor.isInClan) {
    return `${name} left the clan, so the page is hidden.`;
  }
  if (sponsor.hasFreeClanPerks) return "Free clan perks.";
  if (sponsor.patreonTier !== "clan") {
    return "No clan support right now, so the page is hidden.";
  }
  return sponsor.isPatreonForThis
    ? "Clan supporter on Patreon."
    : "Their Patreon doesn't cover this page now, so it is hidden.";
};

export const isEmpty = ({
  banner,
  links,
  logo,
}: Pick<SentPage, "banner" | "links" | "logo">): boolean =>
  logo === null && banner === null && Struct.keys(links).length === 0;

/** Later changes show right away, so never one that has nothing to judge. */
export const canBeApproved = (page: SentPage): boolean =>
  page.status === "pending" && !isEmpty(page);

/** What to know before a decision. */
export const noticesOf = ({
  clanName,
  isClanBlocked,
  owner,
}: SentPage): ReadonlyArray<string> =>
  [
    isClanBlocked
      ? `You blocked ${clanName}, so its page is hidden and nobody can change it.`
      : null,
    owner === null
      ? "Nobody owns the clan here now, so only its staff can change the page."
      : null,
  ].filter(Predicate.isNotNull);
