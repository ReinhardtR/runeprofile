import { getCloudflareContext } from "@opennextjs/cloudflare";

import type { BanReason } from "@runeprofile/runescape";

/**
 * Client for the API worker's AdminRpc entrypoint, reached over the
 * API_ADMIN service binding (see wrangler.jsonc). The types mirror
 * apps/api/src/internal/admin/rpc.ts - keep the two in step.
 */

export type ResendChannel = {
  channelId: string;
  via: ("player" | "clan")[];
  channelName: string | null;
  guildName: string | null;
};

export type ResendResult = {
  channels: {
    channelId: string;
    activityCount: number;
    messagesSent: number;
    error?: string;
  }[];
  skipped?: "no_activities" | "too_many_activities" | "no_watching_channels";
  activitiesNotFound: number;
};

type AdminRpc = {
  listResendChannels(accountId: string): Promise<ResendChannel[]>;
  resendActivities(params: {
    accountId: string;
    activityIds: string[];
    channelId: string;
    ignoreFilters: boolean;
  }): Promise<ResendResult>;
  banAccount(params: {
    accountId: string;
    reason: BanReason;
    note: string | null;
    deletesProfile: boolean;
  }): Promise<void>;
};

export function apiAdmin(): AdminRpc {
  const binding = (getCloudflareContext().env as { API_ADMIN?: unknown })
    .API_ADMIN;
  if (!binding) {
    throw new Error(
      "The API_ADMIN service binding is missing. Locally, run the API with `wrangler dev` alongside the admin app.",
    );
  }
  return binding as AdminRpc;
}
