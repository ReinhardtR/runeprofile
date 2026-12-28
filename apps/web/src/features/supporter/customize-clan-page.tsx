import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ImagePlus, X } from "lucide-react";
import React from "react";

import {
  CLAN_IMAGES,
  CLAN_LINKS,
  CLAN_LINK_KINDS,
  ClanImageKind,
  ClanLinkKind,
  ClanLinks,
  ClanLinksSchema,
} from "@runeprofile/runescape";

import {
  ClanCustomization,
  clanImageUrl,
  disconnectPatreon,
  getClanCustomization,
  saveClanPage,
  startPatreonConnect,
  stopCustomizing,
} from "~/core/api";
import { PATREON_LINK } from "~/core/constants";
import {
  ClanSpotlight,
  clanMomentsQueryOptions,
  clanQueryOptions,
  exampleClanQueryOptions,
} from "~/features/clan";
import { fitClanImage } from "~/features/supporter/clan-image";
import { ClanManagement } from "~/features/supporter/clan-management";
import { CustomizeLayout, Notice } from "~/features/supporter/customize-layout";
import {
  customizeSessionQueryOptions,
  getErrorMessage,
  goToPatreon,
} from "~/features/supporter/customize-session";
import {
  ConnectedPatreon,
  ReplaceChoice,
  SupporterNote,
} from "~/features/supporter/patreon-connection";
import { Button } from "~/shared/components/ui/button";
import { Input } from "~/shared/components/ui/input";

const clanCustomizationQueryOptions = (username: string | undefined) => ({
  queryKey: ["customize-clan", username],
  queryFn: getClanCustomization,
  enabled: !!username,
  staleTime: Infinity,
});

/** Try a logo, banner and links on a clan's page, and save them as its owner. */
export function CustomizeClanPage() {
  const session = useQuery(customizeSessionQueryOptions());
  const username = session.data?.customization?.username;
  const customization = useQuery(clanCustomizationQueryOptions(username));

  if (customization.isError)
    return <Notice>{getErrorMessage(customization.error)}</Notice>;
  if (!session.data || (username && !customization.data))
    return <Notice>Loading</Notice>;
  return (
    <Editor
      // Claiming the clan can bring in the page someone else made for it.
      key={`${username} ${customization.data?.sharedBy}`}
      customization={customization.data}
      problem={session.data.problem}
      replaceOneOf={session.data.replaceOneOf}
    />
  );
}

type Picture = { file: File; url: string };
/** Undefined keeps the saved picture, null takes it off. */
type Draft = Partial<Record<ClanImageKind, Picture | null>> & {
  links: Partial<Record<ClanLinkKind, string>>;
};

function Editor({
  customization,
  problem,
  replaceOneOf,
}: {
  customization: ClanCustomization | undefined;
  problem?: string;
  replaceOneOf?: string[] | null;
}) {
  const saved = customization?.page;
  const [draft, setDraft] = React.useState<Draft>({
    links: saved?.links ?? {},
  });
  const links = ClanLinksSchema.safeParse(draft.links);
  const linkErrors = links.success ? {} : links.error.flatten().fieldErrors;

  const getImageUrl = (kind: ClanImageKind) => {
    const picture = draft[kind];
    if (picture !== undefined) return picture?.url;
    return saved?.[kind] ? clanImageUrl(saved[kind], { own: true }) : undefined;
  };
  const isSaving = useIsMutating() > 0;
  const isBlocked = customization?.status === "blocked";

  return (
    <CustomizeLayout
      problem={problem}
      sidebar={
        <>
          {customization ? (
            <Account
              customization={customization}
              draft={draft}
              replaceOneOf={replaceOneOf}
              links={links.success ? links.data : undefined}
              onSaved={(page) => setDraft({ links: page.links })}
            />
          ) : (
            <LoggedOut />
          )}
          {!isBlocked && (
            // Saving replaces what is filled in with what was saved.
            <fieldset disabled={isSaving} className="contents">
              <PictureField
                kind="logo"
                title="Logo"
                hint="Square, for example 256 × 256."
                url={getImageUrl("logo")}
                onChange={(logo) => setDraft((prev) => ({ ...prev, logo }))}
              />
              <PictureField
                kind="banner"
                title="Banner"
                hint="Shows behind the player, with the top and bottom cut off on wide screens. Best at 1184 × 720 or larger."
                url={getImageUrl("banner")}
                onChange={(banner) => setDraft((prev) => ({ ...prev, banner }))}
              />
              <LinkFields
                values={draft.links}
                errors={linkErrors}
                onChange={(kind, value) =>
                  setDraft((prev) => ({
                    ...prev,
                    links: { ...prev.links, [kind]: value },
                  }))
                }
              />
            </fieldset>
          )}
        </>
      }
    >
      <Preview
        clanName={customization?.clan?.name}
        branding={{
          logoUrl: getImageUrl("logo"),
          bannerUrl: getImageUrl("banner"),
          links: links.success ? links.data : {},
        }}
      />
    </CustomizeLayout>
  );
}

function LoggedOut() {
  return (
    <section className="flex flex-col gap-y-3">
      <h1 className="text-lg font-bold">Customize your clan page</h1>
      <p className="text-muted-foreground">
        Clan supporters can add a logo, a banner and links to their clan's page.
        Try it out here. To put it on your clan's page, open this page with the
        Customize Clan button in the RuneProfile plugin, as the clan's owner or
        staff.
      </p>
      <Button variant="secondary" asChild>
        <a href={PATREON_LINK} target="_blank" rel="noreferrer">
          Become a clan supporter
        </a>
      </Button>
    </section>
  );
}

function Account({
  customization,
  draft,
  replaceOneOf,
  links,
  onSaved,
}: {
  customization: ClanCustomization;
  draft: Draft;
  replaceOneOf?: string[] | null;
  /** Left out while one of them isn't right. */
  links: ClanLinks | undefined;
  onSaved: (page: ClanCustomization["page"]) => void;
}) {
  const {
    username,
    clan,
    hasClanPerks,
    isCovered,
    elsewhere,
    patreon,
    status,
    page,
    management,
  } = customization;
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.removeQueries({ queryKey: ["clan"] });
    return queryClient.invalidateQueries({ queryKey: ["customize-clan"] });
  };

  const save = useMutation({
    mutationFn: saveClanPage,
    onSuccess: (next) => {
      const { queryKey } = clanCustomizationQueryOptions(username);
      queryClient.setQueryData(queryKey, next);
      queryClient.removeQueries({ queryKey: ["clan"], type: "inactive" });
      onSaved(next.page);
    },
  });
  const disconnect = useMutation({
    mutationFn: disconnectPatreon,
    onSuccess: (next) => {
      queryClient.setQueryData(customizeSessionQueryOptions().queryKey, {
        customization: next,
      });
      return refresh();
    },
  });
  const logOut = useMutation({
    mutationFn: stopCustomizing,
    onSuccess: () =>
      queryClient.setQueryData(customizeSessionQueryOptions().queryKey, {
        customization: null,
      }),
  });
  const connect = useMutation({
    mutationFn: startPatreonConnect,
    onSuccess: ({ url }) => goToPatreon(url),
  });
  const actions = [save, disconnect, logOut, connect];
  const error = actions.find((action) => action.error)?.error;
  const isBusy = actions.some((action) => action.isPending);
  const run = (action: () => void) => () => {
    actions.forEach((other) => other.reset());
    action();
  };

  const isChanged =
    draft.logo !== undefined ||
    draft.banner !== undefined ||
    !links ||
    CLAN_LINK_KINDS.some((kind) => links[kind] !== page.links[kind]);
  const explanation = getExplanation(customization);
  const canSave = !!clan?.canEdit && hasClanPerks && status !== "blocked";

  return (
    <section className="flex flex-col gap-y-3">
      <div className="flex items-start justify-between gap-x-4">
        <h1 className="text-lg font-bold">
          {clan ? (
            <Link
              to="/clan/$name"
              params={{ name: clan.name }}
              className="text-secondary-foreground hover:underline"
            >
              {clan.name}
            </Link>
          ) : (
            "Your clan"
          )}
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

      {clan && management && (
        <ClanManagement
          username={username}
          clanName={clan.name}
          management={management}
          queryKey={clanCustomizationQueryOptions(username).queryKey}
        />
      )}

      {clan && <h2 className="mt-3 font-semibold">Clan page</h2>}
      <p className="text-muted-foreground">{getExplanation(customization)}</p>

      {canSave && (
        <Button
          disabled={
            isBusy || !links || (status !== null && isCovered && !isChanged)
          }
          onClick={run(
            () =>
              links &&
              save.mutate({
                username,
                links,
                logo: draft.logo && draft.logo.file,
                banner: draft.banner && draft.banner.file,
                move: !!elsewhere,
              }),
          )}
        >
          {save.isPending
            ? "Saving"
            : elsewhere
              ? "Use it for this clan instead"
              : status === null
                ? "Send in for approval"
                : isChanged || !isCovered
                  ? "Save clan page"
                  : "Saved"}
        </Button>
      )}
      {replaceOneOf && (
        <ReplaceChoice username={username} options={replaceOneOf} />
      )}
      {!hasClanPerks && !patreon && !replaceOneOf && (
        <>
          <Button
            disabled={isBusy}
            onClick={run(() => connect.mutate({ username }))}
          >
            Connect Patreon to {username}
          </Button>
          <SupporterNote>
            Connect a Patreon with the Clan Supporter tier to save your clan's
            page.
          </SupporterNote>
        </>
      )}
      {!hasClanPerks && !replaceOneOf && (
        <Button variant="secondary" asChild>
          <a href={PATREON_LINK} target="_blank" rel="noreferrer">
            Become a clan supporter
          </a>
        </Button>
      )}
      {patreon && (
        <ConnectedPatreon
          username={username}
          patreon={patreon}
          isBusy={isBusy}
          onDisconnect={run(() => disconnect.mutate({ username }))}
        />
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {getErrorMessage(error)}
        </p>
      )}
    </section>
  );
}

function getExplanation({
  username,
  clan,
  hasClanPerks,
  isCovered,
  elsewhere,
  patreon,
  status,
  management,
  sharedBy,
}: ClanCustomization) {
  if (!clan)
    return `${username} isn't in a clan on RuneProfile. If you just joined one, or turned off "Include Clan in Profile" in the plugin, update your profile first.`;
  if (!clan.canEdit)
    return management?.isBlocked
      ? "Its page isn't showing either."
      : management?.canClaim || management?.claim
        ? "You can change its page once the clan is yours here."
        : `Only the owner of ${clan.name} and the staff they pick can change its page. If ${username} just became one, update your profile in the plugin first.`;
  if (status === "blocked")
    return "This clan's page was turned down or taken off. Ask on our Discord if you think that's wrong.";
  if (!hasClanPerks)
    return patreon
      ? "Your Patreon is connected, but without the Clan Supporter tier. Once you have it, you can save your clan's page here."
      : "This is for clan supporters. One Patreon is enough for the whole clan, from the owner or one of the staff.";
  if (sharedBy)
    return `${sharedBy}'s support covers this page, and you can change it too. ${status === "approved" ? "Changes show right away." : "It shows once we've checked it."}`;
  if (elsewhere)
    return `Your Patreon covers one clan page, and that's the one from ${elsewhere} now. You can use it for this clan instead. The other page then stops showing.`;
  if (status !== null && !isCovered)
    return "Your clan's page isn't showing right now. Save it to put your Patreon on it.";
  if (status === "pending")
    return "Sent in. It shows on your clan's page once we've checked it. You can still make changes.";
  if (status === "approved")
    return "Changes show on your clan's page right away.";
  return "We check each clan once before its page shows. After that, changes show right away.";
}

function PictureField({
  kind,
  title,
  hint,
  url,
  onChange,
}: {
  kind: ClanImageKind;
  title: string;
  hint: string;
  url: string | undefined;
  onChange: (picture: Picture | null) => void;
}) {
  const [hasFailed, setHasFailed] = React.useState(false);
  const { width, height } = CLAN_IMAGES[kind];

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const fitted = await fitClanImage(kind, file);
      onChange({ file: fitted, url: URL.createObjectURL(fitted) });
      setHasFailed(false);
    } catch {
      setHasFailed(true);
    }
  };

  return (
    <section>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <div className="flex items-center gap-x-3">
        <label
          className="flex h-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-dashed border-muted-foreground/50 text-muted-foreground focus-within:border-primary hover:border-primary"
          style={{ aspectRatio: `${width} / ${height}` }}
        >
          {url ? (
            <img src={url} alt="" className="size-full object-cover" />
          ) : (
            <ImagePlus className="size-5" />
          )}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            aria-label={`Choose a ${title.toLowerCase()}`}
            className="sr-only"
            onChange={(event) => {
              pick(event.target.files?.[0]);
              // So the same file can be chosen again after taking it off.
              event.target.value = "";
            }}
          />
        </label>
        <div className="flex flex-col items-start gap-y-1 text-xs text-muted-foreground">
          {hint}
          {url && (
            <button
              type="button"
              onClick={() => onChange(null)}
              className="flex cursor-pointer items-center gap-x-1 hover:text-foreground"
            >
              <X className="size-3" />
              Take off
            </button>
          )}
        </div>
      </div>
      {hasFailed && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          This file isn't a picture we can use. Try a PNG or JPG.
        </p>
      )}
    </section>
  );
}

function LinkFields({
  values,
  errors,
  onChange,
}: {
  values: Draft["links"];
  errors: Partial<Record<ClanLinkKind, string[]>>;
  onChange: (kind: ClanLinkKind, value: string) => void;
}) {
  return (
    <section className="flex flex-col gap-y-3">
      <h2 className="font-semibold">Links</h2>
      {CLAN_LINK_KINDS.map((kind) => {
        const { label, example } = CLAN_LINKS[kind];
        const error = errors[kind]?.[0];
        return (
          <label key={kind} className="flex flex-col gap-y-1 text-xs">
            {label}
            <Input
              value={values[kind] ?? ""}
              placeholder={example}
              aria-invalid={!!error}
              onChange={(event) => onChange(kind, event.target.value)}
            />
            {error && <span className="text-destructive">{error}</span>}
          </label>
        );
      })}
    </section>
  );
}

/** The top of the clan's real page, or of our example without a clan. */
function Preview({
  clanName,
  branding,
}: {
  clanName: string | undefined;
  branding: React.ComponentProps<typeof ClanSpotlight>["branding"];
}) {
  const example = useQuery({
    ...exampleClanQueryOptions(),
    enabled: !clanName,
  });
  const clan = useQuery({
    ...clanQueryOptions({ name: clanName ?? "" }),
    enabled: !!clanName,
  });
  const moments = useQuery({
    ...clanMomentsQueryOptions({ name: clanName ?? "" }),
    enabled: !!clanName,
  });

  if (clan.isError || example.isError)
    return <Notice>Could not load the clan.</Notice>;
  return (
    <div className="mx-auto w-full max-w-[1140px] px-4 py-6">
      <ClanSpotlight
        name={clanName ?? "The Pax"}
        clan={clanName ? clan.data : example.data?.clan}
        moments={
          clanName
            ? moments.isError
              ? []
              : moments.data
            : example.data?.moments
        }
        branding={branding}
      />
    </div>
  );
}
