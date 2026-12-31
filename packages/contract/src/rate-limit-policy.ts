import { Context } from "effect";

/** Which limit the requests of a visitor to an endpoint count for. */
export const RateLimitPolicy = Context.Reference<"search" | "customize" | null>(
  "runeprofile/contract/RateLimitPolicy",
  { defaultValue: () => null },
);
