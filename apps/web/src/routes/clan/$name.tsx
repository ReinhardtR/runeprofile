import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  ClientOnly,
  createFileRoute,
  notFound,
  useNavigate,
} from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import React from "react";
import { z } from "zod";

import {
  ClanFeed,
  ClanFeedSkeleton,
  ClanMembers,
  ClanSpotlight,
  FEED_FILTERS,
  FeedFilter,
  clanFeedQueryOptions,
  clanMembersQueryOptions,
  clanMomentsQueryOptions,
  clanQueryOptions,
  getClanBranding,
} from "~/features/clan";
import { Footer, Header } from "~/layouts";
import { Button } from "~/shared/components/ui/button";
import { Skeleton } from "~/shared/components/ui/skeleton";

const FILTER_KEYS = Object.keys(FEED_FILTERS) as [FeedFilter, ...FeedFilter[]];

const clanSearchSchema = z.object({
  tab: z.enum(["members"]).optional().catch(undefined),
  activity: z.enum(FILTER_KEYS).optional().catch(undefined),
});
type ClanSearch = z.infer<typeof clanSearchSchema>;

export const Route = createFileRoute("/clan/$name")({
  component: RouteComponent,
  pendingComponent: PendingComponent,
  // Soon enough to answer a click, late enough not to flash.
  pendingMs: 200,
  pendingMinMs: 300,
  notFoundComponent: ClanNotFoundComponent,
  validateSearch: zodValidator(clanSearchSchema),
  loaderDeps: ({ search }) => search,
  loader: async ({ params: { name }, context: { queryClient }, deps }) => {
    // Not waited for: the page shows placeholders until they are in.
    // The loader also runs on every tab and filter change, where asking again
    // after a failure would reset the spotlight.
    const moments = clanMomentsQueryOptions({ name });
    if (!queryClient.getQueryState(moments.queryKey))
      queryClient.prefetchQuery(moments);
    if (deps.tab === "members") {
      queryClient.prefetchQuery(clanMembersQueryOptions({ name }));
    } else {
      queryClient.prefetchInfiniteQuery(
        clanFeedQueryOptions({
          name,
          activityTypes: deps.activity && FEED_FILTERS[deps.activity].types,
        }),
      );
    }

    const clan = await queryClient.ensureQueryData(clanQueryOptions({ name }));
    if (clan.total === 0) throw notFound();
    return { name: clan.name };
  },
  head: ({ params, loaderData }) => {
    const name = loaderData?.name ?? decodeURIComponent(params.name);
    const title = `${name} (Clan) | RuneProfile`;
    const description = `View the ${name} clan's Old School RuneScape progress and achievements on RuneProfile.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
      ],
    };
  },
});

function RouteComponent() {
  const { name } = Route.useParams();
  const { tab, activity } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: clan } = useSuspenseQuery(clanQueryOptions({ name }));
  const { data: moments, isError: hasNoMoments } = useQuery(
    clanMomentsQueryOptions({ name }),
  );

  const updateSearch = (search: ClanSearch) =>
    navigate({ search, replace: true, resetScroll: false });

  return (
    <>
      <Header />
      <main className="mx-auto min-h-screen w-full max-w-[1140px] px-4 pb-16 pt-6">
        <ClanSpotlight
          key={name}
          name={name}
          clan={clan}
          moments={hasNoMoments ? [] : moments}
          branding={getClanBranding(clan.page)}
        />
        <div className="mb-5 mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b">
          <div role="tablist" className="flex gap-x-6">
            <Tab isActive={!tab} onClick={() => updateSearch({})}>
              Activity
            </Tab>
            <Tab
              isActive={tab === "members"}
              onClick={() => updateSearch({ tab: "members" })}
            >
              Members{" "}
              <span className="ml-1 text-xs tabular-nums text-muted-foreground">
                {clan.total}
              </span>
            </Tab>
          </div>
          {!tab && (
            <div className="flex overflow-x-auto pb-2">
              {[undefined, ...FILTER_KEYS].map((key) => (
                <button
                  key={key ?? "all"}
                  type="button"
                  aria-pressed={activity === key}
                  onClick={() => updateSearch({ activity: key })}
                  className="cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-secondary-foreground"
                >
                  {key ? FEED_FILTERS[key].label : "All"}
                </button>
              ))}
            </div>
          )}
        </div>
        {/* Days and times are in the visitor's time zone, which the server
            doesn't know. */}
        <ClientOnly fallback={<TabSkeleton tab={tab} />}>
          {tab === "members" ? (
            <ClanMembers name={name} />
          ) : (
            <ClanFeed name={name} filter={activity} />
          )}
        </ClientOnly>
      </main>
      <Footer />
    </>
  );
}

function PendingComponent() {
  const { name } = Route.useParams();
  const { tab } = Route.useSearch();
  return (
    <>
      <Header />
      <main className="mx-auto min-h-screen w-full max-w-[1140px] px-4 pb-16 pt-6">
        <ClanSpotlight name={name} clan={undefined} moments={undefined} />
        <Skeleton className="mb-9 mt-8 h-7 w-48" />
        <TabSkeleton tab={tab} />
      </main>
      <Footer />
    </>
  );
}

const TabSkeleton = ({ tab }: Pick<ClanSearch, "tab">) =>
  tab === "members" ? (
    <Skeleton className="h-64 w-full" />
  ) : (
    <ClanFeedSkeleton />
  );

function Tab({
  isActive,
  ...props
}: React.ComponentProps<"button"> & { isActive: boolean }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      className="-mb-px cursor-pointer border-b-2 border-transparent pb-3 font-semibold text-muted-foreground hover:text-foreground aria-selected:border-primary aria-selected:text-foreground"
      {...props}
    />
  );
}

function ClanNotFoundComponent() {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-y-4">
      <p className="text-2xl text-primary-foreground">Clan not found</p>
      <p className="text-center text-muted-foreground">
        Nobody in this clan has a profile yet.
        <br />
        Members show up here once they update their profile with the plugin.
      </p>
      <Button onClick={() => navigate({ to: "/" })}>Home Teleport</Button>
    </div>
  );
}
