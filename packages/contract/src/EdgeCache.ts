import { Context } from "effect";
import { HttpApiMiddleware } from "effect/http-api";

/** How Cloudflare keeps an endpoint's answer, in the data center that made it. */
export const CachePolicy = Context.Reference<{
  /** Each name is a cache of its own. */
  readonly cache: string;
  readonly control: string;
} | null>("runeprofile/contract/CachePolicy", { defaultValue: () => null });

/** Does nothing for an endpoint without a `CachePolicy`. */
export class EdgeCache extends HttpApiMiddleware.Service<EdgeCache>()(
  "runeprofile/contract/EdgeCache",
) {}
