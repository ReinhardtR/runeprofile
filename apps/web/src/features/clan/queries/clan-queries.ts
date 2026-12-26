import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { ActivityEventTypeValue } from "@runeprofile/runescape";

import {
  getAllClanMembers,
  getClanActivities,
  getClanMembers,
  getClanMoments,
  getExampleClan,
} from "~/core/api";

/** Enough to stand in for the moments in a week without any. */
const LEADER_COUNT = 5;
const FEED_PAGE_SIZE = 100;

/** The clan's name and size, with only its highest ranks. */
export const clanQueryOptions = ({ name }: { name: string }) =>
  queryOptions({
    queryKey: ["clan", name],
    queryFn: () => getClanMembers({ name, limit: LEADER_COUNT }),
  });

/** The clan on the homepage, with its moments. Cached for hours. */
export const exampleClanQueryOptions = () =>
  queryOptions({
    queryKey: ["example-clan"],
    queryFn: getExampleClan,
    retry: false,
  });

export const clanMembersQueryOptions = ({ name }: { name: string }) =>
  queryOptions({
    queryKey: ["clan", name, "members"],
    queryFn: async () => (await getAllClanMembers({ name })).members,
  });

export const clanMomentsQueryOptions = ({ name }: { name: string }) =>
  queryOptions({
    queryKey: ["clan", name, "moments"],
    queryFn: async () => (await getClanMoments({ name })).moments,
    // The highest ranks take their place, so don't keep people waiting.
    retry: false,
  });

export const clanFeedQueryOptions = (params: {
  name: string;
  activityTypes: ActivityEventTypeValue[] | undefined;
}) =>
  infiniteQueryOptions({
    queryKey: ["clan", params.name, "feed", params.activityTypes],
    queryFn: ({ pageParam }) =>
      getClanActivities({
        ...params,
        cursor: pageParam,
        limit: FEED_PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

export type ClanActivityEvent = Awaited<
  ReturnType<typeof getClanActivities>
>["activities"][number];

export type Clan = Awaited<ReturnType<typeof getClanMembers>>;
export type ClanMember = Clan["members"][number];
export type ClanMoment = Awaited<
  ReturnType<typeof getClanMoments>
>["moments"][number];
