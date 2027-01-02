import { HttpApi, OpenApi } from "effect/http-api";

import { PublicClansGroup } from "../clans/public-clans-api.ts";
import { PublicDropRatesGroup } from "../drop-rates/public-drop-rates-api.ts";
import { PublicGroupsGroup } from "../groups/public-groups-api.ts";
import { EdgeCache } from "../platform/edge-cache.ts";
import { PublicAccountsGroup } from "../profiles/public-accounts-api.ts";
import { ApiKeyAuth, RateLimits } from "./access.ts";
import { publicDocs } from "./documentation.ts";
import { Failures } from "./errors.ts";

const description = `Public API for accessing Old School RuneScape player data tracked by RuneProfile. Provides granular, read-only endpoints for account stats, collection logs, quests, achievements, personal bests, 3D models, activity feeds, clans and groups.

## Rate Limiting

All API routes are rate-limited. The limits depend on whether you provide an API key:

| Tier | Limit |
|------|-------|
| Anonymous | 30 requests / minute |
| Authenticated | 120 requests / minute |
| Partner | 600 requests / minute |

When the limit is exceeded, the API returns a \`429 Too Many Requests\` response.

Responses are cached for at least 1 minute, so repeated requests for the same resource will return identical data. There is no benefit to polling more frequently than once per minute.

## Times

All times are in UTC. Times in responses have no timezone marker, like \`2026-12-27 16:33:30.796169\`, so tell your date library that they are UTC. In JavaScript: \`new Date(time.replace(" ", "T") + "Z")\`.

## Authentication

Pass your API key via the \`X-API-Key\` header. Keys are optional — all endpoints work without one, just at a lower rate limit. Join the Discord to request an API key or inquire about partner access.

## User-Agent

Please set a descriptive \`User-Agent\` header so we can reach out if there's an issue with your integration. A Discord username works great:

\`\`\`
User-Agent: my-cool-app (@yourdiscord)
\`\`\`

## Support

Join the [RuneProfile Discord](https://discord.com/invite/6XgBcePAfj) for API support, to request an API key, or to report issues.`;

/**
 * For anyone's own tools, so it may only grow. A request goes through the
 * middleware from the last to the first.
 */
export class PublicApi extends HttpApi.make("public")
  .add(
    PublicAccountsGroup,
    PublicClansGroup,
    PublicGroupsGroup,
    PublicDropRatesGroup,
  )
  .prefix("/v1")
  .middleware(EdgeCache)
  .middleware(RateLimits)
  .middleware(ApiKeyAuth)
  .middleware(Failures)
  .annotateMerge(publicDocs)
  .annotateMerge(
    OpenApi.annotations({
      title: "RuneProfile Public API",
      version: "1.0.0",
      description,
    }),
  ) {}
