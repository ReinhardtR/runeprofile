import { ClientResponse, hc } from "hono/client";
import { z } from "zod";

import type { Client } from "@runeprofile/api/client";
import {
  type ActivityEventTypeValue,
  type ClanLinks,
  type Cosmetics,
  HiscoreLeaderboardKey,
} from "@runeprofile/runescape";

// During SSR, API calls skip HTTP entirely and go through the service
// binding to the API worker. In the browser they hit VITE_API_URL — "/api"
// in production (proxied same-origin by the /api/$ server route, no CORS)
// or a direct URL in development. The SSR branch is dead-code-eliminated
// from the client bundle.
const apiFetch: typeof fetch = async (input, init) => {
  if (import.meta.env.SSR) {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (url.startsWith("/api")) {
      const { getWorkerEnv } = await import("~/core/worker-env");
      const env = await getWorkerEnv();
      const target = new URL(
        url.slice("/api".length) || "/",
        "https://runeprofile-api.internal",
      );
      return env.API.fetch(new Request(target, init));
    }
  }
  return fetch(input, init);
};

// @ts-expect-error
const api: Client = hc(import.meta.env.VITE_API_URL, { fetch: apiFetch });

// Logging in works with a cookie, so these always go through our own origin.
// In dev, Vite passes /local-api on to the API on this machine.
const CUSTOMIZE_API_URL = import.meta.env.DEV
  ? "/local-api"
  : import.meta.env.VITE_API_URL;
const customizeApi = (
  hc(CUSTOMIZE_API_URL, { fetch: apiFetch }) as unknown as Client
).customize;

export type Profile = Awaited<ReturnType<typeof getProfile>>;

export async function getProfile(params: { username: string }) {
  const response = await api.profiles[":username"].$get({
    param: {
      username: params.username,
    },
  });
  return await getResponseData(response);
}

export async function getProfileModel(params: { username: string }) {
  const response = await api.profiles.models[":username"].$get({
    param: { username: params.username },
  });
  if (!response.ok) {
    throw new Error(`Could not load model for ${params.username}`);
  }
  return await response.arrayBuffer();
}

/** Returns null when the character has no pet out, which the API answers 204. */
export async function getProfilePetModel(params: { username: string }) {
  const response = await api.profiles.models[":username"].pet.$get({
    param: { username: params.username },
  });
  if (response.status === 204) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Could not load pet model for ${params.username}`);
  }
  return await response.arrayBuffer();
}

export async function getHiscoresData(params: {
  username: string;
  leaderboard: HiscoreLeaderboardKey;
}) {
  const response = await api.hiscores[":leaderboard"][":username"].$get({
    param: {
      leaderboard: params.leaderboard,
      username: params.username,
    },
  });
  return await getResponseData(response);
}

export async function searchProfiles(params: { query: string }) {
  const response = await api.profiles.$get({
    query: {
      q: params.query,
    },
  });
  return await getResponseData(response);
}

export async function getClanMembers(params: {
  name: string;
  cursor?: string;
  direction?: "next" | "prev";
  limit?: number;
}) {
  const response = await api.clans[":name"].$get({
    param: {
      name: params.name,
    },
    query: {
      cursor: params.cursor,
      direction: params.direction,
      limit: params.limit?.toString(),
    },
  });
  return await getResponseData(response);
}

export async function getAllClanMembers(params: { name: string }) {
  const response = await api.clans[":name"].members.$get({ param: params });
  return await getResponseData(response);
}

export async function getClanMoments(params: { name: string }) {
  const response = await api.clans[":name"].moments.$get({ param: params });
  return await getResponseData(response);
}

export async function getClanActivities(params: {
  name: string;
  cursor?: string;
  direction?: "next" | "prev";
  limit?: number;
  activityTypes?: ActivityEventTypeValue[];
}) {
  const response = await api.clans[":name"].activities.$get({
    param: {
      name: params.name,
    },
    query: {
      cursor: params.cursor,
      direction: params.direction,
      limit: params.limit?.toString(),
      activityTypes: params.activityTypes?.join(","),
    },
  });
  return await getResponseData(response);
}

export async function getProfileActivities(params: {
  username: string;
  cursor?: string;
  limit?: number;
  activityTypes?: ActivityEventTypeValue[];
}) {
  const response = await api.profiles[":username"].activities.$get({
    param: {
      username: params.username,
    },
    query: {
      cursor: params.cursor,
      limit: params.limit?.toString(),
      activityTypes: params.activityTypes?.join(","),
    },
  });
  return await getResponseData(response);
}

export async function getExampleClan() {
  const response = await api.metrics["example-clan"].$get();
  return await getResponseData(response);
}

export async function getMetrics() {
  const response = await api.metrics.$get();
  return await getResponseData(response);
}

export type EventLeaderboardEntry = Awaited<
  ReturnType<typeof getEventLeaderboards>
>["clog"][number];

export async function getEventLeaderboards() {
  const response = await api.metrics["event-leaderboards"].$get();
  return await getResponseData(response);
}

export type Group = Awaited<ReturnType<typeof getGroup>>;

export async function getGroup(params: { name: string }) {
  const response = await api.groups[":name"].$get({
    param: {
      name: params.name,
    },
  });
  return await getResponseData(response);
}

export async function getGroupActivities(params: {
  name: string;
  page?: number;
}) {
  const response = await api.groups[":name"].activities.$get({
    param: {
      name: params.name,
    },
    query: {
      page: String(params.page ?? 1),
    },
  });
  return await getResponseData(response);
}

export async function getBatchHiscores(params: {
  usernames: string[];
  leaderboard: HiscoreLeaderboardKey;
}) {
  const response = await api.hiscores.batch.$post({
    json: {
      usernames: params.usernames,
      leaderboard: params.leaderboard,
    },
  });
  return await getResponseData(response);
}

export type Customization = Awaited<ReturnType<typeof getCustomization>>;

export async function getCustomization() {
  return await getResponseData(await customizeApi.session.$get());
}

/** Trades the one-time link from the plugin for a login. */
export async function startCustomizing(params: { token: string }) {
  const response = await customizeApi.session.$post({ json: params });
  return await getResponseData(response);
}

export async function stopCustomizing() {
  return await getResponseData(await customizeApi.logout.$post());
}

/* Changes name the profile on screen: another tab may have logged in to a
 * different one since, and the server refuses those. */

export async function saveLook(params: { username: string; look: Cosmetics }) {
  return await getResponseData(await customizeApi.look.$post({ json: params }));
}

/** Returns Patreon's page to continue on. */
export async function startPatreonConnect(params: { username: string }) {
  const response = await customizeApi.patreon.start.$post({ json: params });
  return await getResponseData(response);
}

export async function finishPatreonConnect(params: {
  code: string;
  state: string;
}) {
  const response = await customizeApi.patreon.finish.$post({ json: params });
  return await getResponseData(response);
}

/** Connects the Patreon that was just approved, in place of another profile. */
export async function replacePatreonProfile(params: {
  username: string;
  replace: string;
}) {
  const response = await customizeApi.patreon.replace.$post({ json: params });
  return await getResponseData(response);
}

export async function disconnectPatreon(params: { username: string }) {
  const response = await customizeApi.patreon.disconnect.$post({
    json: params,
  });
  return await getResponseData(response);
}

export type ClanCustomization = Awaited<
  ReturnType<typeof getClanCustomization>
>;

export async function getClanCustomization() {
  return await getResponseData(await customizeApi.clan.$get());
}

/** Asks for the owner's rights in the clan this player is in. */
export async function claimClan(params: { username: string }) {
  return await getResponseData(
    await customizeApi.clan.claim.$post({ json: params }),
  );
}

export async function setClanStaff(params: {
  username: string;
  member: string;
  isStaff: boolean;
}) {
  return await getResponseData(
    await customizeApi.clan.staff.$post({ json: params }),
  );
}

/** A picture left out stays as it is, null takes it off. */
export async function saveClanPage({
  logo,
  banner,
  links,
  username,
  move,
}: {
  username: string;
  /** Stops the clan page of the other profile on the same Patreon. */
  move: boolean;
  links: ClanLinks;
  logo?: File | null;
  banner?: File | null;
}) {
  const response = await customizeApi.clan.$post({
    form: {
      username,
      links: JSON.stringify(links),
      ...(logo !== undefined && { logo: logo ?? "" }),
      ...(banner !== undefined && { banner: banner ?? "" }),
      ...(move && { move: "true" as const }),
    },
  });
  return await getResponseData(response);
}

export const clanImageUrl = (fileName: string, options?: { own?: boolean }) =>
  `${options?.own ? CUSTOMIZE_API_URL : import.meta.env.VITE_API_URL}/clan-images/${fileName}`;

export class RuneProfileApiError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "RuneProfileApiError";
    this.code = code;
  }
}

const RuneProfileApiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
});

async function getResponseData<TData>(
  response: ClientResponse<TData, number, "json">,
): Promise<TData> {
  const unexpectedError = new RuneProfileApiError(
    "UnexpectedError",
    "Something unexpected went wrong",
  );

  const data = await response.json().catch(() => {
    throw unexpectedError;
  });

  if (response.ok) return data as TData;

  const parsedError = RuneProfileApiErrorSchema.safeParse(data);

  throw parsedError.success
    ? new RuneProfileApiError(parsedError.data.code, parsedError.data.message)
    : unexpectedError;
}
