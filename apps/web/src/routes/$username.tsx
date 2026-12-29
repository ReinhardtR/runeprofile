import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import {
  ErrorComponentProps,
  Link,
  createFileRoute,
  notFound,
  useNavigate,
} from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import { TriangleAlert } from "lucide-react";
import React from "react";

import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape";

import { RuneProfileApiError, getProfile } from "~/core/api";
import {
  ProfileSidePanel,
  ProfileView,
  hiscoresQueryOptions,
} from "~/features/profile/components";
import { ProfileSearch, profileSearchSchema } from "~/features/profile/search";
import { Footer } from "~/layouts";
import { UnexpectedErrorPage } from "~/shared/components/UnexpectedErrorPage";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "~/shared/components/ui/alert";
import { Button } from "~/shared/components/ui/button";

function profileQueryOptions(username: string) {
  return queryOptions({
    queryKey: ["profile", { username }],
    queryFn: () => getProfile({ username }),
  });
}

const PROFILE_END_ID = "profile-end";

export const Route = createFileRoute("/$username")({
  component: RouteComponent,
  errorComponent: ErrorComponent,
  notFoundComponent: ProfileNotFoundComponent,
  validateSearch: zodValidator(profileSearchSchema),
  loader: async ({ params, context }) => {
    // OSRS usernames are 1-12 characters — anything else can never exist,
    // and the API would reject it with a validation error instead of
    // AccountNotFound.
    const username = decodeURIComponent(params.username);
    if (username.length === 0 || username.length > 12) {
      throw notFound();
    }

    try {
      const profile = await context.queryClient.fetchQuery(
        profileQueryOptions(params.username),
      );

      // Fire-and-forget warmup for the hiscores tab; the result isn't awaited,
      // so on the server it would just be a wasted API call. Waits for the
      // profile because the leaderboard depends on its account type.
      if (typeof window !== "undefined") {
        context.queryClient.prefetchQuery(
          hiscoresQueryOptions({
            username: params.username,
            leaderboard: getHiscoreLeaderboardForAccountType(
              profile.accountType.id,
            ),
          }),
        );
      }

      return profile;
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
    // loaderData has the canonical casing; the URL param is the fallback for
    // client-side navigations where head() re-runs before the loader.
    const username =
      loaderData?.username ?? decodeURIComponent(params.username);
    const title = `${username} | RuneProfile`;
    const description = `View ${username}'s Old School RuneScape progress and achievements on RuneProfile.`;
    const ogImage = `https://runeprofile.com/og/${encodeURIComponent(username)}.png`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        {
          property: "og:url",
          content: `https://runeprofile.com/${encodeURIComponent(username)}`,
        },
        { property: "og:image", content: ogImage },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: ogImage },
      ],
      links: loaderData && [
        // The HTML arrives in pieces, and the side-by-side layout jumps if it is
        // painted before the last panels are in. Holds the first paint for them.
        {
          rel: "expect",
          href: `#${PROFILE_END_ID}`,
          blocking: "render",
          media: "(min-width: 1280px)",
        },
      ],
    };
  },
});

function RouteComponent() {
  const params = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  const { data: profile } = useSuspenseQuery(
    profileQueryOptions(params.username),
  );

  const updateSearch = React.useCallback(
    (updates: Partial<ProfileSearch>) => {
      navigate({
        search: (prev) => ({ ...prev, ...updates }),
        resetScroll: false,
      });
    },
    [navigate],
  );

  const content = (
    <ProfileView
      profile={profile}
      search={search}
      updateSearch={updateSearch}
      className="profile-scale"
    />
  );

  return (
    <>
      {/* A grid, so the side panel has its width before it has arrived. */}
      <div className="grid grid-cols-[minmax(0,1fr)_4rem] min-h-screen overflow-x-clip relative">
        {profile.nameContested ? (
          <div className="flex w-full min-w-0 flex-col">
            <NameContestedNotice username={profile.username} />
            {content}
          </div>
        ) : (
          content
        )}

        <ProfileSidePanel
          username={profile.username}
          accountTypeId={profile.accountType.id}
        />
      </div>
      {/* After the profile, not around it: Chrome stops waiting as soon as the
          element opens. */}
      <div id={PROFILE_END_ID} hidden />
      <Footer />
    </>
  );
}

function NameContestedNotice({ username }: { username: string }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6">
      <Alert variant="info">
        <TriangleAlert />
        <AlertTitle>This may be the previous owner of this name</AlertTitle>
        <AlertDescription>
          <p>
            Another account recently reported the name {username}. If it's
            yours, keep the plugin on and the name moves over once we can
            confirm it. If you also own the account shown here, log into it with
            the plugin on to speed this up.
          </p>
        </AlertDescription>
      </Alert>
    </div>
  );
}

function ProfileNotFoundComponent() {
  const params = Route.useParams();
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-y-4 items-center justify-center min-h-screen">
      <p className="text-2xl text-primary-foreground">Account not found.</p>
      <p className="text-muted-foreground text-center">
        No profile found for{" "}
        <span className="text-secondary-foreground">
          {decodeURIComponent(params.username)}
        </span>
        . Make sure you have updated your profile using the plugin.
        <br />
        If needed you can follow the guide{" "}
        <Link to="/info/guide" className="text-secondary-foreground underline">
          here
        </Link>
        .
      </p>
      <p className="max-w-md px-4 text-sm text-muted-foreground text-center">
        Recently changed your name? Log in with the plugin on to update it. If
        your new name was used by another account, your profile can stay under
        your old name until we confirm the change.
      </p>
      <Button onClick={() => navigate({ to: "/" })}>Home Teleport</Button>
    </div>
  );
}

function ErrorComponent(props: ErrorComponentProps) {
  const isAccountNotFound =
    props.error instanceof RuneProfileApiError &&
    props.error.code === "AccountNotFound";

  if (!isAccountNotFound) {
    return <UnexpectedErrorPage />;
  }

  return <ProfileNotFoundComponent />;
}
