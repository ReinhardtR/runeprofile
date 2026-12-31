import type { Holder } from "../accounts/account.ts";

export const holderText = (holder: Holder | null): string =>
  holder === null
    ? "Nobody has this name"
    : `${holder.username} has it, idle for ${holder.idleDays} days${holder.isStale ? " (stale)" : ""}`;
