import { Context } from "effect";

/** Which limit the requests of a visitor to an endpoint count for. */
export const RateLimitPolicy = Context.Reference<
  "search" | "clanSearch" | "customize" | "plugin" | "hiscores" | null
>("runeprofile/contract/RateLimitPolicy", { defaultValue: () => null });

/**
 * Without it they only count, for what a plugin sends once and would lose. The
 * log says who goes over the limit.
 */
export const RefusesTooMany = Context.Reference<boolean>(
  "runeprofile/contract/RefusesTooMany",
  { defaultValue: () => true },
);
