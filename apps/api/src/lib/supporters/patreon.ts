import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { Database } from "@runeprofile/db";
import { SupportTier } from "@runeprofile/runescape";

import { RuneProfilePatreonError } from "~/lib/errors";
import {
  getConnectedPatreons,
  setPatreonTier,
} from "~/lib/supporters/supporters";

const OAUTH_URL = "https://www.patreon.com/oauth2/authorize";
const API_URL = "https://www.patreon.com/api/oauth2";
const REQUEST_TIMEOUT_MS = 10_000;

/** Unset locally and until the Patreon app exists, hence all optional. */
export type PatreonEnv = Partial<{
  PATREON_CLIENT_ID: string;
  PATREON_CLIENT_SECRET: string;
  PATREON_WEBHOOK_SECRET: string;
  PATREON_CAMPAIGN_ID: string;
  PATREON_SUPPORTER_TIER_ID: string;
  PATREON_CLAN_TIER_ID: string;
  /** Only the first one. Patreon replaces it on use, and KV has the latest. */
  PATREON_CREATOR_REFRESH_TOKEN: string;
}>;

export function requireEnv<K extends keyof PatreonEnv>(
  env: PatreonEnv,
  key: K,
) {
  const value = env[key];
  if (value) return value;
  console.error({ event: "patreon_not_configured", missing: key });
  throw RuneProfilePatreonError;
}

/** Throws when one isn't set, or everyone on it would count as a free member. */
const getOurTiers = (env: PatreonEnv) => ({
  clan: requireEnv(env, "PATREON_CLAN_TIER_ID"),
  supporter: requireEnv(env, "PATREON_SUPPORTER_TIER_ID"),
});

/** Only our own paid tiers count, so free members get nothing. */
function getSupportTier(
  env: PatreonEnv,
  tierIds: string[],
): SupportTier | null {
  const ours = getOurTiers(env);
  if (tierIds.includes(ours.clan)) return "clan";
  return tierIds.includes(ours.supporter) ? "supporter" : null;
}

async function patreonFetch<T>(
  schema: z.ZodType<T>,
  path: string,
  init: RequestInit,
): Promise<T> {
  let status: number | undefined;
  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { ...init.headers, "User-Agent": "RuneProfile" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    status = response.status;
    if (!response.ok) throw new Error(`Patreon answered ${status}`);
    return schema.parse(await response.json());
  } catch (error) {
    // Without the body, which can hold tokens.
    console.error({
      event: "patreon_request_failed",
      path: path.split("?")[0],
      status,
      error_name: error instanceof Error ? error.name : "unknown",
    });
    throw RuneProfilePatreonError;
  }
}

/* ---------- connecting ---------- */

const requestTokens = <T>(
  schema: z.ZodType<T>,
  env: PatreonEnv,
  params: Record<string, string>,
) =>
  patreonFetch(schema, "/token", {
    method: "POST",
    body: new URLSearchParams({
      ...params,
      client_id: requireEnv(env, "PATREON_CLIENT_ID"),
      client_secret: requireEnv(env, "PATREON_CLIENT_SECRET"),
    }),
  });

export function getAuthorizeUrl(
  env: PatreonEnv,
  params: { state: string; redirectUri: string },
) {
  return `${OAUTH_URL}?${new URLSearchParams({
    response_type: "code",
    client_id: requireEnv(env, "PATREON_CLIENT_ID"),
    redirect_uri: params.redirectUri,
    // Who they are, and their membership to us. Not their email.
    scope: "identity",
    state: params.state,
  })}`;
}

const reference = z.object({ id: z.string() });
const memberSchema = z.object({
  attributes: z.object({ full_name: z.string().nullish() }).optional(),
  relationships: z.object({
    currently_entitled_tiers: z.object({ data: z.array(reference) }),
    // Null when they deleted their Patreon account.
    user: z.object({ data: reference.nullish() }).optional(),
  }),
});
const tierIdsOf = (member: z.infer<typeof memberSchema>) =>
  member.relationships.currently_entitled_tiers.data.map(({ id }) => id);

const identitySchema = z.object({
  data: reference,
  included: z.array(z.object({ type: z.string() }).passthrough()).optional(),
});

/** Who approved the login, and what they support us with right now. */
export async function getPatreonFromCode(
  env: PatreonEnv,
  params: { code: string; redirectUri: string },
) {
  const { access_token } = await requestTokens(
    z.object({ access_token: z.string() }),
    env,
    {
      grant_type: "authorization_code",
      code: params.code,
      redirect_uri: params.redirectUri,
    },
  );
  const query = new URLSearchParams({
    include: "memberships,memberships.currently_entitled_tiers",
  });
  // The token isn't kept: webhooks and the daily sync take it from here.
  const identity = await patreonFetch(identitySchema, `/v2/identity?${query}`, {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  const tierIds = (identity.included ?? [])
    .filter(({ type }) => type === "member")
    .flatMap((member) => {
      const parsed = memberSchema.safeParse(member);
      return parsed.success ? tierIdsOf(parsed.data) : [];
    });
  return { userId: identity.data.id, tier: getSupportTier(env, tierIds) };
}

/* ---------- staying up to date ---------- */

export function isValidWebhook(
  env: PatreonEnv,
  body: string,
  signature: string | undefined,
) {
  const expected = createHmac("md5", requireEnv(env, "PATREON_WEBHOOK_SECRET"))
    .update(body)
    .digest();
  const actual = Buffer.from(signature ?? "", "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Reads a member from a webhook. Null when it isn't about a membership. */
export function parseWebhook(env: PatreonEnv, event: string, body: string) {
  if (!event.startsWith("members:")) return null;
  const { data } = z
    .object({ data: memberSchema })
    .parse(JSON.parse(body) as unknown);
  const userId = data.relationships.user?.data?.id;
  if (!userId) return null;
  const isGone = event === "members:delete";
  return {
    userId,
    name: data.attributes?.full_name ?? null,
    tier: isGone ? null : getSupportTier(env, tierIdsOf(data)),
    // Not for free members, unlike members:create.
    isNew: event === "members:pledge:create",
  };
}

const CREATOR_TOKEN_KEY = "patreon:creator-refresh-token";

async function getCreatorAccessToken(env: PatreonEnv, kv: KVNamespace) {
  const refresh = (refreshToken: string) =>
    requestTokens(
      z.object({ access_token: z.string(), refresh_token: z.string() }),
      env,
      { grant_type: "refresh_token", refresh_token: refreshToken },
    );
  const useSecret = () =>
    refresh(requireEnv(env, "PATREON_CREATOR_REFRESH_TOKEN"));
  const latest = await kv.get(CREATOR_TOKEN_KEY);
  // When the latest is refused, setting a new secret has to be enough.
  const tokens = await (latest
    ? refresh(latest).catch(useSecret)
    : useSecret());
  await kv.put(CREATOR_TOKEN_KEY, tokens.refresh_token);
  return tokens.access_token;
}

const campaignSchema = z.object({
  data: z.object({
    relationships: z.object({ tiers: z.object({ data: z.array(reference) }) }),
  }),
});

const membersSchema = z.object({
  data: z.array(memberSchema),
  meta: z
    .object({
      pagination: z.object({
        cursors: z.object({ next: z.string().nullish() }).nullish(),
        total: z.number().optional(),
      }),
    })
    .optional(),
});

/**
 * Compares every connected profile to Patreon, in case a webhook got lost. It
 * stops before changing anything when a request fails or an answer can't be
 * right, so trouble at Patreon can't take away someone's perks.
 */
export async function syncPatreon(
  db: Database,
  kv: KVNamespace,
  env: PatreonEnv,
) {
  if (!env.PATREON_CLIENT_ID) return;
  const campaignId = requireEnv(env, "PATREON_CAMPAIGN_ID");
  // Before asking Patreon, so someone who connects meanwhile isn't judged by a
  // list that is older than their membership.
  const connected = await getConnectedPatreons(db);
  const headers = {
    Authorization: `Bearer ${await getCreatorAccessToken(env, kv)}`,
  };

  const campaign = await patreonFetch(
    campaignSchema,
    `/v2/campaigns/${campaignId}?include=tiers`,
    { headers },
  );
  const existing = campaign.data.relationships.tiers.data.map(({ id }) => id);
  if (!Object.values(getOurTiers(env)).every((id) => existing.includes(id))) {
    console.error({ event: "patreon_sync_stopped", reason: "unknown tier id" });
    throw RuneProfilePatreonError;
  }

  let read = 0;
  let total = 0;
  const tiers = new Map<string, SupportTier | null>();
  let cursor: string | null | undefined;
  do {
    const query = new URLSearchParams({
      include: "currently_entitled_tiers,user",
      "page[count]": "500",
      ...(cursor && { "page[cursor]": cursor }),
    });
    const page = await patreonFetch(
      membersSchema,
      `/v2/campaigns/${campaignId}/members?${query}`,
      { headers },
    );
    read += page.data.length;
    total = page.meta?.pagination.total ?? total;
    for (const member of page.data) {
      const userId = member.relationships.user?.data?.id;
      if (userId) tiers.set(userId, getSupportTier(env, tierIdsOf(member)));
    }
    cursor = page.meta?.pagination.cursors?.next;
  } while (cursor);

  if (read < total) {
    console.error({ event: "patreon_sync_stopped", reason: "incomplete list" });
    throw RuneProfilePatreonError;
  }

  let changed = 0;
  for (const { userId, tier } of connected) {
    const current = tiers.get(userId) ?? null;
    if (current === tier) continue;
    if (await setPatreonTier(db, userId, current, { from: tier })) changed++;
  }
  console.log({
    event: "patreon_synced",
    members: tiers.size,
    connected: connected.length,
    changed,
  });
}
