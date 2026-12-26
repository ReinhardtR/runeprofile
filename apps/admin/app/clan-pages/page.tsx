import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

import { CLAN_LINKS, CLAN_LINK_KINDS } from "@runeprofile/runescape";

import { ClanPageActions } from "./ClanPageActions";
import { type ClanPageRow, getClanPages } from "./actions";

export const dynamic = "force-dynamic";

const IMAGES_URL = "https://api.runeprofile.com/clan-images";

export default async function ClanPagesPage() {
  const pages = await getClanPages();
  const pending = pages.filter((page) => page.status === "pending").length;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Clan Pages</h1>
      <p className="text-sm text-muted-foreground">
        What clan supporters put on their clan&apos;s page. A clan is approved
        once. Later changes show right away, until you block it.{" "}
        <span className="font-medium text-foreground">{pending}</span> waiting.
      </p>
      {pages.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing sent in yet.</p>
      )}
      {pages.map((page) => (
        <ClanPageCard key={page.accountId} page={page} />
      ))}
    </div>
  );
}

function ClanPageCard({ page }: { page: ClanPageRow }) {
  const support = page.hasFreeClanPerks
    ? "Free clan perks"
    : page.patreonTier === "clan"
      ? page.hasPatreonClanPage
        ? "Clan supporter on Patreon"
        : "Their Patreon doesn't cover this page now, so it is hidden"
      : "No clan support right now, so the page is hidden";
  return (
    <Card className="flex-row flex-wrap items-start gap-6 p-4">
      <div className="flex gap-3">
        <ClanImage file={page.logo} label="logo" className="size-24" />
        <ClanImage file={page.banner} label="banner" className="h-24 w-40" />
      </div>
      <div className="min-w-60 flex-1 space-y-1 text-sm">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <a
            href={`https://runeprofile.com/clan/${encodeURIComponent(page.clanName)}`}
            target="_blank"
            rel="noreferrer"
            className="hover:underline"
          >
            {page.clanName}
          </a>
          <Badge variant={page.status === "pending" ? "default" : "outline"}>
            {page.status}
          </Badge>
        </h2>
        <p>
          From{" "}
          <a
            href={`https://runeprofile.com/${encodeURIComponent(page.username)}`}
            target="_blank"
            rel="noreferrer"
            className="font-medium hover:underline"
          >
            {page.username}
          </a>
          , last synced {new Date(`${page.lastSync}Z`).toUTCString()}
        </p>
        <p className="text-muted-foreground">
          {page.memberCount} {page.memberCount === 1 ? "member" : "members"} on
          RuneProfile. {support}.
        </p>
        {!(page.isInClan && (page.isOwner || page.isClanEditor)) ? (
          <p className="text-destructive">
            {page.isInClan
              ? "Not the owner of this clan anymore, so the page is hidden."
              : "Not in this clan anymore, so the page is hidden."}
          </p>
        ) : (
          !page.isOwner && <p>Not the owner, but has your permission.</p>
        )}
        {page.replaces && page.status === "pending" && (
          <p className="text-destructive">
            The version by {page.replaces} is approved now. Approving this one
            replaces it.
          </p>
        )}
        {page.otherOwners.length > 0 && (
          <p className="text-destructive">
            {page.isOwner ? "Also says to be the owner" : "Owner"}:{" "}
            {page.otherOwners.join(", ")}. Check who is right before you
            approve.
          </p>
        )}
        <ul>
          {CLAN_LINK_KINDS.map(
            (kind) =>
              page.links[kind] && (
                <li key={kind}>
                  {CLAN_LINKS[kind].label}:{" "}
                  <a
                    href={page.links[kind]}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="break-all underline"
                  >
                    {page.links[kind]}
                  </a>
                </li>
              ),
          )}
        </ul>
      </div>
      <ClanPageActions
        accountId={page.accountId}
        clanName={page.clanName}
        status={page.status}
        updatedAt={page.updatedAt}
      />
    </Card>
  );
}

function ClanImage({
  file,
  label,
  className,
}: {
  file: string | null;
  label: string;
  className: string;
}) {
  const classes = `${className} shrink-0 rounded-md border`;
  return file ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${IMAGES_URL}/${file}`}
      alt={label}
      className={`${classes} object-cover`}
    />
  ) : (
    <div
      className={`${classes} flex items-center justify-center text-xs text-muted-foreground`}
    >
      No {label}
    </div>
  );
}
