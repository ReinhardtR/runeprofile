// Must match the rate-limit bindings in apps/api (src/public/v1/middleware/rate-limit.ts).
export const API_KEY_TIERS = ["standard", "partner"] as const;
export type ApiKeyTier = (typeof API_KEY_TIERS)[number];

export function isApiKeyTier(value: string): value is ApiKeyTier {
  return (API_KEY_TIERS as readonly string[]).includes(value);
}
