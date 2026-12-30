import { Context } from "effect";

/** How Cloudflare keeps an endpoint's answer, in the data center that made it. */
export const CachePolicy = Context.Reference<{
  /** Each name is a cache of its own. */
  readonly cache: string;
  readonly control: string;
} | null>("runeprofile/contract/CachePolicy", { defaultValue: () => null });
