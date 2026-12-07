"use server";

import {
  type ResendChannel,
  type ResendResult,
  apiAdmin,
} from "@/lib/api-admin.server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/require-admin";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  accounts,
  activities,
  clanActivities,
  withValues,
} from "@runeprofile/db";
import { ActivityEvent } from "@runeprofile/runescape";

export async function getAccountActivities(
  accountId: string,
  page: number = 1,
  pageSize: number = 50,
) {
  await requireAdmin();

  const offset = (page - 1) * pageSize;

  // Get account info first
  console.log("Looking for account with ID:", accountId);
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, accountId),
    columns: { id: true, username: true },
  });

  console.log("Found account:", account);
  if (!account) {
    throw new Error(`Account not found with ID: ${accountId}`);
  }

  // Get activities with pagination
  const activitiesQuery = db
    .select({
      id: activities.id,
      type: activities.type,
      data: activities.data,
      createdAt: activities.createdAt,
    })
    .from(activities)
    .where(eq(activities.accountId, accountId))
    .orderBy(desc(activities.createdAt))
    .limit(pageSize + 1) // Fetch one extra to check if there are more
    .offset(offset);

  const results = await activitiesQuery;

  // Check if there are more results
  const hasMore = results.length > pageSize;
  const activitiesPage = hasMore ? results.slice(0, pageSize) : results;

  // Get total count for the first page
  let totalCount = 0;
  if (page === 1) {
    const countResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(activities)
      .where(eq(activities.accountId, accountId));
    totalCount = countResult[0]?.count || 0;
  }

  return {
    account,
    activities: activitiesPage,
    totalCount,
    hasMore,
    currentPage: page,
  };
}

export async function deleteAccountActivities(
  accountId: string,
  activityIds: string[],
) {
  await requireAdmin();

  if (!activityIds.length) {
    return { deleted: 0 };
  }

  // Verify all activities belong to the account (security check)
  const activityCheck = await db
    .select({ id: activities.id })
    .from(activities)
    .where(
      and(
        eq(activities.accountId, accountId),
        inArray(activities.id, activityIds),
      ),
    );

  const validActivityIds = activityCheck.map((a) => a.id);

  if (validActivityIds.length !== activityIds.length) {
    throw new Error("Some activities do not belong to this account");
  }

  // Delete activities in chunks
  await withValues(validActivityIds, (values) =>
    db.delete(activities).where(inArray(activities.id, values)),
  );

  revalidatePath(`/accounts/${accountId}/activities`);

  return { deleted: validActivityIds.length };
}

export async function getActivityTypeStats(accountId: string) {
  await requireAdmin();

  // Get activities count by type for this account
  const typeStatsResult = await db
    .select({
      type: activities.type,
      count: sql<number>`count(*)`,
    })
    .from(activities)
    .where(eq(activities.accountId, accountId))
    .groupBy(activities.type)
    .orderBy(desc(sql<number>`count(*)`));

  return typeStatsResult;
}

export async function updateActivity(
  accountId: string,
  activityId: string,
  activityData: ActivityEvent,
  createdAt: string,
) {
  await requireAdmin();

  // Verify the activity exists and belongs to this account
  const existingActivity = await db.query.activities.findFirst({
    where: and(
      eq(activities.id, activityId),
      eq(activities.accountId, accountId),
    ),
    columns: { id: true },
  });

  if (!existingActivity) {
    throw new Error("Activity not found or does not belong to this account");
  }

  // Validate timestamp
  const timestamp = new Date(createdAt);
  if (isNaN(timestamp.getTime())) {
    throw new Error("Invalid timestamp format");
  }

  // Update the activity using raw SQL
  await db
    .update(activities)
    .set({
      type: activityData.type,
      data: activityData.data,
      createdAt: timestamp.toISOString().slice(0, 19).replace("T", " "),
    })
    .where(eq(activities.id, activityId));

  revalidatePath(`/accounts/${accountId}/activities`);
  return { updated: true };
}

export async function createActivity(
  accountId: string,
  activityData: ActivityEvent,
  createdAt?: string,
) {
  await requireAdmin();

  // Verify the account exists and get clan info
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, accountId),
    columns: { id: true, clanName: true },
  });

  if (!account) {
    throw new Error("Account not found");
  }

  // Validate timestamp or use current time
  let timestamp: Date;
  if (createdAt) {
    timestamp = new Date(createdAt);
    if (isNaN(timestamp.getTime())) {
      throw new Error("Invalid timestamp format");
    }
  } else {
    timestamp = new Date();
  }

  // Generate a UUID for the activity
  const activityId = crypto.randomUUID();
  const createdAtStr = timestamp.toISOString().slice(0, 19).replace("T", " ");

  await db.transaction(async (tx) => {
    await tx.insert(activities).values({
      id: activityId,
      accountId,
      type: activityData.type,
      data: activityData.data,
      createdAt: createdAtStr,
    });

    if (account.clanName) {
      await tx.insert(clanActivities).values({
        activityId,
        clanName: account.clanName.toLowerCase(),
        activityType: activityData.type,
        createdAt: createdAtStr,
      });
    }
  });

  revalidatePath(`/accounts/${accountId}/activities`);
  return { created: true, id: activityId };
}

// ── Resend activities to a Discord channel ──────────────────────────────
//
// Goes through the API worker's AdminRpc (service binding), which posts
// via the same path as a profile sync. These return a result object rather
// than throwing: Next.js hides a thrown server-action error's message in
// production builds.

export async function getResendChannels(
  accountId: string,
): Promise<
  { ok: true; data: ResendChannel[] } | { ok: false; message: string }
> {
  await requireAdmin();

  try {
    return { ok: true, data: await apiAdmin().listResendChannels(accountId) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[discord-resend] listing channels: ${message}`);
    return { ok: false, message };
  }
}

export async function resendActivitiesToDiscord(params: {
  accountId: string;
  activityIds: string[];
  channelId: string;
  ignoreFilters: boolean;
}): Promise<{ ok: true; data: ResendResult } | { ok: false; message: string }> {
  await requireAdmin();

  try {
    return { ok: true, data: await apiAdmin().resendActivities(params) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[discord-resend] resending: ${message}`);
    return { ok: false, message };
  }
}
