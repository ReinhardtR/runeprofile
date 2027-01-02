import { Context } from "effect";

/** How Cloudflare keeps an endpoint's answer, in the data center that made it. */
export const CachePolicy = Context.Reference<{
  /**
   * Each name is a cache of its own. It takes a new one when the answer changes,
   * as what the version before kept is still in it. Null when only others may
   * keep the answer.
   */
  readonly cache: string | null;
  /**
   * The parameters that change the answer. With these, others in an address
   * don't make an answer of their own.
   */
  readonly query?: ReadonlyArray<string>;
  readonly control: string;
} | null>("runeprofile/contract/CachePolicy", { defaultValue: () => null });
