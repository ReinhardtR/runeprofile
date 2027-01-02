import { Predicate, Struct } from "effect";

import { knownAs } from "../accounts/known-as.ts";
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

const listOf = (names: ReadonlyArray<string>) => names.join(" and ");

const ownersText = (owners: ReadonlyArray<string>) =>
  `The ${owners.length === 1 ? "owner is" : "owners are"} ${listOf(owners)}.`;

/** Who sent it, when that isn't simply the owner. */
const senderText = (page: SentPage): string | null => {
  const { isClanEditor, isInClan, isOwner, otherOwners } = page;
  const username = knownAs(page);
  if (!isInClan) {
    return `${username} sent it, but left the clan, so the page is hidden.`;
  }
  const hasOthers = otherOwners.length > 0;
  if (isOwner) {
    return hasOthers
      ? `${username} sent it as the owner, but ${listOf(otherOwners)} also ${otherOwners.length === 1 ? "says" : "say"} to be the owner.`
      : null;
  }
  const owners = hasOthers ? ` ${ownersText(otherOwners)}` : "";
  return isClanEditor
    ? `${username} sent it, as you let them edit the page.${owners}`
    : `${username} sent it, but isn't the owner anymore, so the page is hidden.${owners}`;
};

export const isEmpty = ({ banner, links, logo }: SentPage): boolean =>
  logo === null && banner === null && Struct.keys(links).length === 0;

/** Later changes show right away, so never one that has nothing to judge. */
export const canBeApproved = (page: SentPage): boolean =>
  (page.status === "pending" || page.status === "replaced") && !isEmpty(page);

/** What to know before a decision, in at most two lines. */
export const noticesOf = (page: SentPage): ReadonlyArray<string> => {
  const { isInClan, isOwner, otherOwners, replaces } = page;
  const isDisputed = isInClan && isOwner && otherOwners.length > 0;
  const consequences = [
    replaces === null
      ? null
      : `Approving it replaces the page of ${replaces} that is there now.`,
    isDisputed ? "Find out who is right first." : null,
  ].filter(Predicate.isNotNull);
  return [
    senderText(page),
    canBeApproved(page) && consequences.length > 0
      ? consequences.join(" ")
      : null,
  ].filter(Predicate.isNotNull);
};
