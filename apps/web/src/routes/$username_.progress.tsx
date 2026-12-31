import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import {
  ErrorComponentProps,
  createFileRoute,
  notFound,
} from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";

import { RuneProfileApiError, getProfileProgress } from "~/core/api";
import { ProfileNotFound } from "~/features/profile/components/profile-not-found";
import {
  ProgressPage,
  ProgressSearch,
  progressSearchSchema,
} from "~/features/progress";
import { Footer, Header } from "~/layouts";
import { UnexpectedErrorPage } from "~/shared/components/UnexpectedErrorPage";
import { Skeleton } from "~/shared/components/ui/skeleton";

const progressQueryOptions = (username: string) =>
  queryOptions({
    queryKey: ["profile", { username }, "progress"],
    queryFn: () => getProfileProgress({ username }),
  });

export const Route = createFileRoute("/$username_/progress")({
  component: RouteComponent,
  pendingComponent: PendingComponent,
  // Soon enough to answer a click, late enough not to flash.
  pendingMs: 200,
  pendingMinMs: 300,
  errorComponent: ErrorComponent,
  notFoundComponent: NotFoundComponent,
  validateSearch: zodValidator(progressSearchSchema),
  loader: async ({ params, context: { queryClient } }) => {
    // Longer names can't exist, and the API would call them invalid.
    const username = decodeURIComponent(params.username);
    if (username.length === 0 || username.length > 12) throw notFound();
    try {
      const data = await queryClient.fetchQuery(
        progressQueryOptions(params.username),
      );
      return { username: data.username };
    } catch (error) {
      // Thrown as notFound() so it survives SSR serialization (loader errors
      // thrown on the server are redacted) and returns a real 404 status.
      if (
        error instanceof RuneProfileApiError &&
        error.code === "AccountNotFound"
      ) {
        throw notFound();
      }
      throw error;
    }
  },
  head: ({ params, loaderData }) => {
    const username =
      loaderData?.username ?? decodeURIComponent(params.username);
    const title = `${username}'s progress | RuneProfile`;
    const description = `See what ${username} gained in Old School RuneScape: XP, boss kills and collection log slots over time.`;
    const ogImage = `https://runeprofile.com/og/${encodeURIComponent(username)}.png`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:image", content: ogImage },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: ogImage },
      ],
    };
  },
});

function RouteComponent() {
  const { username } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(progressQueryOptions(username));

  const updateSearch = (updates: ProgressSearch) =>
    navigate({
      search: (previous) => ({ ...previous, ...updates }),
      replace: true,
      resetScroll: false,
    });

  return (
    <>
      <Header />
      <ProgressPage
        // Another player starts over with the latest days.
        key={data.username}
        data={data}
        search={search}
        updateSearch={updateSearch}
      />
      <Footer />
    </>
  );
}

function PendingComponent() {
  return (
    <>
      <Header />
      <main className="mx-auto min-h-screen w-full max-w-[1140px] px-4 pb-16 pt-4">
        <Skeleton className="h-[60px] w-72" />
        <Skeleton className="mb-5 mt-5 h-8 w-full" />
        <Skeleton className="h-[540px] w-full" />
        <Skeleton className="mt-4 h-80 w-full" />
      </main>
      <Footer />
    </>
  );
}

function NotFoundComponent() {
  const { username } = Route.useParams();
  return <ProfileNotFound username={decodeURIComponent(username)} />;
}

function ErrorComponent({ error }: ErrorComponentProps) {
  return error instanceof RuneProfileApiError &&
    error.code === "AccountNotFound" ? (
    <NotFoundComponent />
  ) : (
    <UnexpectedErrorPage />
  );
}
