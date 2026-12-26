import { useQuery } from "@tanstack/react-query";
import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import React from "react";
import { z } from "zod";

import {
  BACKDROPS,
  CosmeticsSchema,
  HEART_DESIGNS,
  HeartDesign,
  NAME_EFFECTS,
  PANEL_THEMES,
  SUPPORTER_BADGES,
} from "@runeprofile/runescape";

import { getProfile } from "~/core/api";
import { ClanSpotlight, clanQueryOptions } from "~/features/clan";
import { PlayerName } from "~/features/clan/components/player-name";
import { ProfileView } from "~/features/profile/components";
import { ProfileSearch } from "~/features/profile/search";
import { BACKDROP_SCENES, Badge, StyledName } from "~/features/supporter";
import { Panel, PanelThemeProvider } from "~/shared/components/osrs";
import { cn } from "~/shared/utils";

const searchSchema = CosmeticsSchema.extend({
  u: z.string().default("pgn"),
  view: z.enum(["profile", "clan", "hearts", "link"]).default("profile"),
  badge: z.enum(["supporter", "early-supporter"]).optional(),
  branding: z.boolean().default(true),
});
type Search = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/lab")({
  validateSearch: (search) => {
    const result = searchSchema.safeParse(search);
    return result.success ? result.data : searchSchema.parse({});
  },
  component: Lab,
});

const VIEWS = {
  profile: "Profile",
  clan: "Clan page",
  hearts: "Heart options",
  link: "Link preview",
};

/** Temporary: every supporter cosmetic, on a real profile and clan page. */
function Lab() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { u, view, badge, branding, ...cosmetics } = search;
  const { data: profile, isError } = useQuery({
    queryKey: ["lab", u],
    queryFn: () => getProfile({ username: u }),
    retry: false,
  });
  const [profileSearch, setProfileSearch] = React.useState<ProfileSearch>({});
  const [images, setImages] = React.useState({ logo: LOGO, banner: BANNER });

  const update = (changes: Partial<Search>) =>
    navigate({
      search: { ...search, ...changes },
      replace: true,
      resetScroll: false,
    });

  return (
    <div className="flex min-h-screen max-lg:flex-col">
      <aside className="flex shrink-0 flex-col gap-y-5 border-r bg-card p-4 text-sm lg:sticky lg:top-0 lg:h-screen lg:w-[290px] lg:overflow-y-auto">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const name = new FormData(event.currentTarget).get("name");
            update({ u: String(name) });
          }}
        >
          <input
            key={u}
            name="name"
            defaultValue={u}
            aria-label="Player"
            className="w-full rounded-md border bg-background px-2.5 py-1.5"
          />
        </form>
        <div className="grid grid-cols-2 gap-1.5">
          {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((option) => (
            <Option
              key={option}
              isSelected={view === option}
              onClick={() => update({ view: option })}
            >
              {VIEWS[option]}
            </Option>
          ))}
        </div>

        <Choices
          title="Backdrop"
          options={BACKDROPS}
          value={cosmetics.backdrop}
          onChange={(backdrop) => update({ backdrop, view: "profile" })}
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
          value={cosmetics.nameEffect}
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
          value={cosmetics.panelTheme}
          onChange={(panelTheme) => update({ panelTheme, view: "profile" })}
          render={(texture, label) => (
            <span className="block">
              <span className="relative block h-12 overflow-hidden">
                <PanelThemeProvider value={texture}>
                  <Panel className="absolute top-2 left-2 h-32 w-60" />
                </PanelThemeProvider>
              </span>
              {label}
            </span>
          )}
        />
        <Choices
          title="Badge"
          options={SUPPORTER_BADGES}
          value={badge}
          onChange={(badge) => update({ badge })}
          render={(option, label) => (
            <span className="flex items-center gap-x-2">
              <Badge badge={option} />
              {label}
            </span>
          )}
        />
        <section>
          <h2 className="mb-2 font-semibold">Clan supporter</h2>
          <Option
            isSelected={branding}
            onClick={() => update({ branding: !branding, view: "clan" })}
          >
            Logo, banner and links
          </Option>
          {(["logo", "banner"] as const).map((kind) => (
            <label key={kind} className="mt-2 block text-muted-foreground">
              Try your own {kind}
              <input
                type="file"
                accept="image/*"
                className="mt-1 block w-full text-xs"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const url = URL.createObjectURL(file);
                  setImages((previous) => ({ ...previous, [kind]: url }));
                  update({ branding: true, view: "clan" });
                }}
              />
            </label>
          ))}
        </section>
      </aside>

      <main className="min-w-0 flex-1 overflow-x-clip">
        {view === "hearts" ? (
          <Hearts username={u} />
        ) : view === "link" ? (
          <img
            alt="Link preview"
            className="mx-auto w-full max-w-[1000px] p-6"
            src={`/og/${encodeURIComponent(u)}.png?name=${cosmetics.nameEffect ?? ""}&badge=${badge ?? ""}`}
          />
        ) : !profile ? (
          <p className="p-16 text-center">
            {isError ? "Player not found" : "Loading"}
          </p>
        ) : view === "profile" ? (
          <ProfileView
            profile={profile}
            search={profileSearch}
            updateSearch={(updates) =>
              setProfileSearch((previous) => ({ ...previous, ...updates }))
            }
            cosmetics={cosmetics}
            badge={badge}
          />
        ) : (
          <div className="mx-auto max-w-[1140px] px-4 py-6">
            <div className="mb-6 rounded-lg border bg-card p-4">
              <p className="mb-2 text-xs text-muted-foreground">
                The name in lists
              </p>
              <PlayerName
                username={profile.username}
                accountType={profile.accountType}
                rankIcon={profile.clan?.icon ?? null}
                nameEffect={cosmetics.nameEffect}
                badge={badge}
              />
            </div>
            {profile.clan ? (
              <ClientOnly>
                <LabClan
                  name={profile.clan.name}
                  images={branding ? images : undefined}
                />
              </ClientOnly>
            ) : (
              <p>This player isn't in a clan.</p>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function Hearts({ username }: { username: string }) {
  return (
    <div className="mx-auto grid max-w-[900px] gap-4 p-8 sm:grid-cols-2">
      {(Object.keys(HEART_DESIGNS) as HeartDesign[]).map((design, index) => (
        <section key={design} className="rounded-lg border bg-card p-5">
          <h2 className="mb-4 font-semibold">
            {index + 1}. {design}
          </h2>
          <div className="flex items-end gap-x-8">
            <Badge badge="supporter" design={design} size={84} />
            <Badge badge="early-supporter" design={design} size={84} />
          </div>
          {(["supporter", "early-supporter"] as const).map((badge) => (
            <p
              key={badge}
              className="mt-4 flex items-center gap-x-2 font-runescape text-xl font-bold leading-none text-osrs-white solid-text-shadow"
            >
              {username}
              <Badge badge={badge} design={design} />
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}

function LabClan({
  name,
  images,
}: {
  name: string;
  images?: { logo: string; banner: string };
}) {
  const { data: clan } = useQuery(clanQueryOptions({ name }));
  if (!clan) return null;
  return (
    <ClanSpotlight
      name={name}
      clan={clan}
      branding={
        images && {
          logoUrl: images.logo,
          bannerUrl: images.banner,
          links: {
            discord: "https://discord.com",
            website: "https://runeprofile.com",
            youtube: "https://youtube.com",
          },
        }
      }
    />
  );
}

function Choices<T extends string>({
  title,
  options,
  value,
  onChange,
  render = (_, label) => label,
}: {
  title: string;
  options: Record<T, string>;
  value?: T;
  onChange: (value?: T) => void;
  render?: (option: T, label: string) => React.ReactNode;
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

const svg = (content: string) =>
  `data:image/svg+xml,${encodeURIComponent(content)}`;

// Stand-ins for what a clan would upload.
const LOGO = svg(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#1d2b3a"/><path d="M32 8 52 16V33C52 45 43 53 32 57 21 53 12 45 12 33V16Z" fill="#c9a227"/><path d="M32 13 47 19V33C47 42 40 48 32 52 24 48 17 42 17 33V19Z" fill="#23415c"/><path d="M32 20 36 30 46 31 38 37 41 46 32 41 23 46 26 37 18 31 28 30Z" fill="#f1dd8b"/></svg>`,
);
const BANNER = svg(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 450" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#1b2748"/><stop offset=".6" stop-color="#7a4a5e"/><stop offset="1" stop-color="#d88a55"/></linearGradient></defs><rect width="1200" height="450" fill="url(#s)"/><circle cx="820" cy="250" r="56" fill="#ffd9a0"/><path d="M0 330 160 200 290 300 430 170 610 330 760 230 930 340 1060 220 1200 320V450H0Z" fill="#3a2f4d"/><path d="M0 390 210 300 400 380 640 300 860 390 1040 320 1200 380V450H0Z" fill="#1d1a2b"/></svg>`,
);
