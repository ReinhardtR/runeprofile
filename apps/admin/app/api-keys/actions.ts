"use server";

import { isApiKeyTier } from "@/lib/api-key-tiers";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/require-admin";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";

import { apiKeys } from "@runeprofile/db";

export async function getApiKeys() {
  await requireAdmin();

  return db.query.apiKeys.findMany({
    columns: {
      id: true,
      name: true,
      tier: true,
      active: true,
      createdAt: true,
    },
    orderBy: (table, { desc }) => [desc(table.createdAt)],
  });
}

async function hashKey(key: string): Promise<string> {
  const encoded = new TextEncoder().encode(key);
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoded);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The API caches key lookups in KV for 5 minutes (apps/api/src/public/v1/middleware/api-key.ts).
// Clearing that entry makes tier, active and delete changes apply on the next request.
async function clearApiKeyCache(keyHash: string): Promise<void> {
  try {
    const { env } = getCloudflareContext();
    await env.KV.delete(`api_key:${keyHash}`);
  } catch (error) {
    console.error("Failed to clear API key cache:", error);
  }
}

export async function createApiKey(name: string, tier: string) {
  await requireAdmin();
  if (!isApiKeyTier(tier)) throw new Error("Invalid tier");

  const id = crypto.randomUUID();
  const rawKey = `rp_${crypto.randomUUID().replace(/-/g, "")}`;
  const keyHash = await hashKey(rawKey);

  await db.insert(apiKeys).values({
    id,
    keyHash,
    name,
    tier,
    active: true,
  });

  // Return the raw key only on creation — it cannot be retrieved later
  return { id, rawKey };
}

export async function toggleApiKeyActive(id: string) {
  await requireAdmin();

  const key = await db.query.apiKeys.findFirst({
    where: eq(apiKeys.id, id),
    columns: { id: true, active: true, keyHash: true },
  });
  if (!key) throw new Error("API key not found");

  const newActive = !key.active;
  await db.update(apiKeys).set({ active: newActive }).where(eq(apiKeys.id, id));
  await clearApiKeyCache(key.keyHash);
  return { active: newActive };
}

export async function setApiKeyTier(id: string, tier: string) {
  await requireAdmin();
  if (!isApiKeyTier(tier)) throw new Error("Invalid tier");

  const [updated] = await db
    .update(apiKeys)
    .set({ tier })
    .where(eq(apiKeys.id, id))
    .returning({ keyHash: apiKeys.keyHash });
  if (!updated) throw new Error("API key not found");

  await clearApiKeyCache(updated.keyHash);
  return { tier };
}

export async function deleteApiKey(id: string) {
  await requireAdmin();

  const [deleted] = await db
    .delete(apiKeys)
    .where(eq(apiKeys.id, id))
    .returning({ keyHash: apiKeys.keyHash });
  if (deleted) await clearApiKeyCache(deleted.keyHash);
}
