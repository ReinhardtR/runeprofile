import type { RefusedProfile } from "../bans/bans-api.ts";
import type { Candidate } from "../clan-owners/clan-owners-api.ts";
import type { SentPage } from "../clan-pages/clan-pages-api.ts";
import { canBeApproved } from "../clan-pages/support-text.ts";

// What waits for a decision is on the front page, all the rest is on
// "Decided". Both ask here, so that it is always on one of them.

export const isPageWaiting = (page: SentPage): boolean =>
  canBeApproved(page) && !page.isClanBlocked;

/**
 * Not while they couldn't get the clan anyway. Their own one can get the name of
 * one that we blocked.
 */
export const isClaimWaiting = ({
  claim,
  isClanBlocked,
  isGameOwner,
  owns,
}: Candidate): boolean =>
  claim?.status === "pending" &&
  isGameOwner &&
  (!isClanBlocked || owns !== null);

export const isRefusalWaiting = ({ isAllowed }: RefusedProfile): boolean =>
  !isAllowed;
