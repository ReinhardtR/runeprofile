import type { RefusedProfile } from "../bans/bans-api.ts";
import type { SentPage } from "../clan-pages/clan-pages-api.ts";

// What waits for a decision is on the front page, all the rest is on
// "Decided". Both ask here, so that it is always on one of them.

export const isPageWaiting = ({ status }: SentPage): boolean =>
  status === "pending";

export const isRefusalWaiting = ({ isAllowed }: RefusedProfile): boolean =>
  !isAllowed;
