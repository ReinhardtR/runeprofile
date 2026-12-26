import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { Search } from "lucide-react";
import React from "react";

import {
  BACKDROPS,
  Cosmetics,
  NAME_EFFECTS,
  PANEL_THEMES,
} from "@runeprofile/runescape";

import {
  Customization,
  disconnectPatreon,
  getProfile,
  saveLook,
  startPatreonConnect,
  stopCustomizing,
} from "~/core/api";
import Logo from "~/core/assets/misc/logo.png";
import { PATREON_LINK } from "~/core/constants";
import { ProfileView } from "~/features/profile/components";
import { CharacterCard } from "~/features/profile/components/character/character-card";
import { ProfileSearch } from "~/features/profile/search";
import { isSearchDialogOpenAtom } from "~/features/search";
import { BACKDROP_SCENES } from "~/features/supporter/backdrops";
import {
  customizeSessionQueryOptions,
  getErrorMessage,
  storeDraft,
  takeDraft,
} from "~/features/supporter/customize-session";
import { StyledName } from "~/features/supporter/name";
import { Panel, PanelThemeProvider } from "~/shared/components/osrs";
import { Button } from "~/shared/components/ui/button";
import { cn } from "~/shared/utils";

const EXAMPLE_PLAYER = "pgn";

/** Try every look on a real profile, and save one if you're a supporter. */
export function CustomizePage() {
  const session = useQuery(customizeSessionQueryOptions());

  if (!session.data) return <Notice>Loading</Notice>;
  return (
    <Editor
      // Starts over with the saved look when someone logs in or out.
      key={session.data.customization?.username ?? ""}
      customization={session.data.customization}
      problem={session.data.problem}
    />
  );
}

/** Instead of the site's header, which would sit on top of the profile. */
function TopRow({ className }: { className?: string }) {
  const setIsSearchOpen = useSetAtom(isSearchDialogOpenAtom);
  return (
    <div className={cn("flex items-center justify-between", className)}>
      <Link to="/" className="flex items-center gap-x-2">
        <img src={Logo} alt="" width={42} height={42} />
        <span className="flex flex-col text-lg font-black leading-none tracking-wide">
          <span className="text-primary">RUNE</span>
          <span className="text-secondary-foreground">PROFILE</span>
        </span>
      </Link>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Search for a player"
        onClick={() => setIsSearchOpen(true)}
      >
        <Search className="size-4" />
      </Button>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[70vh] w-full flex-col items-center justify-center gap-y-4 text-muted-foreground">
      {children}
    </div>
  );
}

function Editor({
  customization,
  problem,
}: {
  customization: Customization | null;
  problem?: string;
}) {
  const [look, setLook] = React.useState<Cosmetics>(
    () => takeDraft() ?? customization?.cosmetics ?? {},
  );
  const update = (changes: Cosmetics) =>
    setLook((previous) => ({ ...previous, ...changes }));

  return (
    <div className="flex min-h-screen max-lg:flex-col">
      <TopRow className="bg-card px-5 py-3 lg:hidden" />
      <aside className="flex shrink-0 flex-col gap-y-6 bg-card p-5 text-sm max-lg:order-2 lg:sticky lg:top-0 lg:h-screen lg:w-[320px] lg:overflow-y-auto lg:border-r">
        <TopRow className="max-lg:hidden" />
        {problem && (
          <p
            role="alert"
            className="rounded-md border border-destructive p-3 text-foreground"
          >
            {problem}
          </p>
        )}
        {customization ? (
          <Account customization={customization} look={look} />
        ) : (
          <LoggedOut />
        )}
        <Choices
          title="Backdrop"
          options={BACKDROPS}
          value={look.backdrop}
          onChange={(backdrop) => update({ backdrop })}
          render={(backdrop, label) => (
            <span className="flex items-center gap-x-2">
              <span
                className="size-3 shrink-0 rounded-full"
                style={{ background: BACKDROP_SCENES[backdrop].colors[1] }}
              />
              {label}
            </span>
          )}
        />
        <Choices
          title="Name effect"
          options={NAME_EFFECTS}
          value={look.nameEffect}
          onChange={(nameEffect) => update({ nameEffect })}
          render={(nameEffect, label) => (
            <span className="font-runescape text-lg font-bold leading-none solid-text-shadow">
              <StyledName username={label} effect={nameEffect} />
            </span>
          )}
        />
        <Choices
          title="Panel theme"
          options={PANEL_THEMES}
          value={look.panelTheme}
          onChange={(panelTheme) => update({ panelTheme })}
          render={(panelTheme, label) => (
            <>
              <span
                className="pointer-events-none relative mb-1 block h-12 overflow-hidden"
                aria-hidden
              >
                <PanelThemeProvider value={panelTheme}>
                  <Panel className="absolute left-2 top-2 h-32 w-60" />
                </PanelThemeProvider>
              </span>
              {label}
            </>
          )}
        />
      </aside>
      <main className="min-w-0 flex-1 overflow-x-clip lg:flex lg:items-center">
        <Preview
          username={customization?.username ?? EXAMPLE_PLAYER}
          badge={customization?.badge ?? "supporter"}
          look={look}
        />
      </main>
    </div>
  );
}

function LoggedOut() {
  return (
    <section className="flex flex-col gap-y-3">
      <h1 className="text-lg font-bold">Customize your profile</h1>
      <p className="text-muted-foreground">
        Try the looks supporters can put on their profile. To use one on yours,
        open this page from the RuneProfile plugin. That way we know the account
        is yours.
      </p>
      <Button variant="secondary" asChild>
        <a href={PATREON_LINK} target="_blank" rel="noreferrer">
          Become a supporter
        </a>
      </Button>
    </section>
  );
}

function Account({
  customization,
  look,
}: {
  customization: Customization;
  look: Cosmetics;
}) {
  const { username, badge, patreon, cosmetics } = customization;
  const queryClient = useQueryClient();
  const { queryKey } = customizeSessionQueryOptions();
  const show = (next: Customization | null) => {
    queryClient.setQueryData(queryKey, { customization: next });
    queryClient.removeQueries({ queryKey: ["profile"] });
  };

  const save = useMutation({
    mutationFn: saveLook,
    onSuccess: (saved) => {
      // Left behind when someone came back from Patreon with the back button.
      takeDraft();
      show(saved);
    },
  });
  const disconnect = useMutation({
    mutationFn: disconnectPatreon,
    onSuccess: show,
  });
  const logOut = useMutation({
    mutationFn: stopCustomizing,
    onSuccess: () => show(null),
  });
  const connect = useMutation({
    mutationFn: startPatreonConnect,
    onSuccess: ({ url }) => {
      storeDraft(look);
      window.location.assign(url);
    },
  });

  const actions = [save, disconnect, logOut, connect];
  const error = actions.find((action) => action.error)?.error;
  const isBusy = actions.some((action) => action.isPending);
  const run = (action: () => void) => () => {
    actions.forEach((other) => other.reset());
    action();
  };

  const isSaved = (["backdrop", "nameEffect", "panelTheme"] as const).every(
    (key) => look[key] === cosmetics[key],
  );

  return (
    <section className="flex flex-col gap-y-3">
      <div className="flex items-start justify-between gap-x-4">
        <h1 className="text-lg font-bold">
          Customize{" "}
          <Link
            to="/$username"
            params={{ username }}
            className="text-secondary-foreground hover:underline"
          >
            {username}
          </Link>
        </h1>
        <button
          type="button"
          disabled={isBusy}
          onClick={run(() => logOut.mutate())}
          className="mt-1 shrink-0 cursor-pointer text-xs text-muted-foreground hover:underline"
        >
          Log out
        </button>
      </div>

      {badge ? (
        <Button
          disabled={isBusy || isSaved}
          onClick={run(() => save.mutate({ username, look }))}
        >
          {save.isPending ? "Saving" : isSaved ? "Saved" : "Save look"}
        </Button>
      ) : (
        <p className="text-muted-foreground">
          {patreon
            ? "Your Patreon is connected, but it has no active membership. Once it does, you can save a look here."
            : "Looks are for supporters. Connect your Patreon to save one. It covers one RuneScape account at a time, and you can move it later."}
        </p>
      )}

      {!patreon && (
        // Named, so nobody connects their Patreon to someone else's profile.
        <Button
          variant={badge ? "outline" : "default"}
          disabled={isBusy}
          onClick={run(() => connect.mutate({ username }))}
        >
          Connect Patreon to {username}
        </Button>
      )}
      {!badge && (
        <Button variant="secondary" asChild>
          <a href={PATREON_LINK} target="_blank" rel="noreferrer">
            Become a supporter
          </a>
        </Button>
      )}
      {patreon && (
        <p className="flex justify-between gap-x-4 text-xs text-muted-foreground">
          Patreon connected
          <button
            type="button"
            disabled={isBusy}
            onClick={run(() => disconnect.mutate({ username }))}
            className="cursor-pointer hover:underline"
          >
            Disconnect
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {getErrorMessage(error)}
        </p>
      )}
    </section>
  );
}

function Preview({
  username,
  badge,
  look,
}: {
  username: string;
  badge: NonNullable<Customization["badge"]>;
  look: Cosmetics;
}) {
  const isWide = useIsWide();
  const [search, setSearch] = React.useState<ProfileSearch>({});
  const { data, isError } = useQuery({
    queryKey: ["profile", { username }],
    queryFn: () => getProfile({ username }),
  });

  if (!data) {
    return (
      <Notice>{isError ? "Could not load the profile." : "Loading"}</Notice>
    );
  }
  const profile = { ...data, perks: { ...look, badge } };
  // On a phone the whole profile would push the choices far out of sight.
  if (!isWide) {
    return (
      <PanelThemeProvider value={look.panelTheme}>
        <div className="flex justify-center py-6">
          <CharacterCard profile={profile} />
        </div>
      </PanelThemeProvider>
    );
  }
  return (
    <ProfileView
      profile={profile}
      search={search}
      updateSearch={(updates) =>
        setSearch((previous) => ({ ...previous, ...updates }))
      }
    />
  );
}

const WIDE = "(min-width: 1024px)";

const useIsWide = () =>
  React.useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );

function Choices<T extends string>({
  title,
  options,
  value,
  onChange,
  render,
}: {
  title: string;
  options: Record<T, string>;
  value?: T;
  onChange: (value?: T) => void;
  render: (option: T, label: string) => React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <div className="grid grid-cols-2 gap-1.5">
        <Option isSelected={!value} onClick={() => onChange(undefined)}>
          None
        </Option>
        {(Object.keys(options) as T[]).map((option) => (
          <Option
            key={option}
            isSelected={value === option}
            onClick={() => onChange(option)}
          >
            {render(option, options[option])}
          </Option>
        ))}
      </div>
    </section>
  );
}

function Option({
  isSelected,
  ...props
}: React.ComponentProps<"button"> & { isSelected: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      className={cn(
        "min-h-9 w-full cursor-pointer rounded-md border px-2.5 py-1 text-left text-xs hover:border-primary",
        isSelected && "border-primary bg-primary/15",
      )}
      {...props}
    />
  );
}
