import type { NameCheck } from "@runeprofile/contract/admin-rpc";
import type { TagColor } from "@runeprofile/ui/tag";

import { daysAgo } from "./days-ago.ts";
import type { NameClaim } from "./names-api.ts";

export interface Verdict {
  /** As far as the hiscores know, nobody else has a right to the name. */
  readonly isFree: boolean;
  readonly tag: readonly [text: string, color: TagColor];
  /** Who has the name now, and what the hiscores say. */
  readonly facts: string;
}

const free = (facts: string): Verdict => ({
  isFree: true,
  tag: ["Free", "success"],
  facts,
});

const doubtful = (facts: string, text = "Not sure"): Verdict => ({
  isFree: false,
  tag: [text, "warning"],
  facts,
});

/** Whether to give a name that is free here. Doubtful without an answer. */
export const verdictOf = (
  {
    username,
    wantedName: { holder },
  }: Pick<NameClaim, "username" | "wantedName">,
  check: NameCheck | null,
): Verdict => {
  const hasNow =
    holder === null
      ? "Nobody has it now"
      : `${holder.username} has it, last here ${daysAgo(holder.idleDays)}`;
  if (check === null || check.hiscores === "unavailable") {
    return doubtful(`${hasNow}. The hiscores didn't answer`, "Couldn't check");
  }
  if ((check.holder === null) !== (holder === null)) {
    return doubtful("This changed since you opened the page");
  }
  if (check.hiscores === "unknown") {
    const facts = `${hasNow}. Not on the hiscores`;
    return holder === null ? free(facts) : doubtful(facts);
  }
  const { fit } = check.claimant;
  if (holder !== null && check.holder?.fit === "match") {
    return fit === "match"
      ? doubtful(`${hasNow}. Hiscores match both`)
      : {
          isFree: false,
          tag: [`Is ${holder.username}'s`, "danger"],
          facts: `Hiscores match ${holder.username}, last here ${daysAgo(holder.idleDays)}`,
        };
  }
  if (fit === "match") return free(`${hasNow}. Hiscores match ${username}`);
  return doubtful(
    fit === "close"
      ? `${hasNow}. Hiscores are close to ${username}, not the same`
      : `${hasNow}. Hiscores don't match ${username}`,
  );
};
