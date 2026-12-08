"use server";

import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/require-admin";
import { desc, eq, sql } from "drizzle-orm";

import { accounts, activities } from "@runeprofile/db";
import { type ActivityEvent } from "@runeprofile/runescape";

// ── Account search ──────────────────────────────────────────────────────

export async function searchAccountsForSimulator(query: string) {
  await requireAdmin();

  const raw = query.trim();
  if (!raw) return [];

  const term = raw.toLowerCase();
  return db
    .select({
      id: accounts.id,
      username: accounts.username,
      accountType: accounts.accountType,
      clanName: accounts.clanName,
    })
    .from(accounts)
    .where(sql`lower(${accounts.username}) like ${`%${term}%`}`)
    .orderBy(
      sql`CASE
        WHEN lower(${accounts.username}) = ${term} THEN 0
        WHEN lower(${accounts.username}) LIKE ${`${term}%`} THEN 1
        ELSE 2
      END`,
      accounts.username,
    )
    .limit(10);
}

// ── Fetch recent activities ─────────────────────────────────────────────

export async function getRecentActivities(accountId: string) {
  await requireAdmin();

  return db
    .select({
      id: activities.id,
      type: activities.type,
      data: activities.data,
      createdAt: activities.createdAt,
    })
    .from(activities)
    .where(eq(activities.accountId, accountId))
    .orderBy(desc(activities.createdAt))
    .limit(50);
}

// ── Calls to the API's /simulate endpoints ──────────────────────────────
//
// These actions return a result object instead of throwing: in production
// builds Next.js replaces a thrown server-action error with React's generic
// error #441, so the client would never see the real reason.

export type SimulatorResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

async function callSimulateApi<T>(
  path: string,
  body: unknown,
  read: (res: Response) => Promise<T>,
): Promise<SimulatorResult<T>> {
  const apiUrl = process.env.API_URL;
  if (!apiUrl) {
    return {
      ok: false,
      message:
        "API_URL is not configured. Add it to your environment variables (e.g. http://localhost:8787).",
    };
  }

  let res: Response;
  try {
    res = await fetch(`${apiUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    const message = `Could not reach the API: ${err instanceof Error ? err.message : String(err)}`;
    console.error(`[discord-simulator] ${path}: ${message}`);
    return { ok: false, message };
  }

  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const message =
      (json as { message?: string } | null)?.message ??
      `API error (${res.status})`;
    console.error(`[discord-simulator] ${path}: ${res.status} ${message}`);
    return { ok: false, message };
  }

  try {
    return { ok: true, data: await read(res) };
  } catch (err) {
    const message = `Could not read the API's response: ${err instanceof Error ? err.message : String(err)}`;
    console.error(`[discord-simulator] ${path}: ${message}`);
    return { ok: false, message };
  }
}

// ── Send embeds via the API's /simulate/discord endpoint ────────────────

export async function sendDiscordEmbeds(params: {
  channelId: string;
  activities: ActivityEvent[];
  rsn: string;
  accountType?: number;
  format?: "embeds" | "cards";
}): Promise<SimulatorResult<{ sent: number }>> {
  await requireAdmin();

  return callSimulateApi(
    "/simulate/discord",
    params,
    async (res) => (await res.json()) as { sent: number },
  );
}

// ── Preview a card without sending it ───────────────────────────────────

/**
 * Renders the card image exactly as the send path would and returns it as
 * a data URL for display in the simulator.
 */
export async function previewDiscordCard(params: {
  activity: ActivityEvent;
  rsn: string;
  accountType?: number;
}): Promise<SimulatorResult<string>> {
  await requireAdmin();

  return callSimulateApi(
    "/simulate/discord/card-preview",
    {
      activities: [params.activity],
      rsn: params.rsn,
      accountType: params.accountType,
    },
    async (res) => {
      const bytes = Buffer.from(await res.arrayBuffer());
      return `data:image/png;base64,${bytes.toString("base64")}`;
    },
  );
}
