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
        <ClanPageCard key={page.clanId} page={page} />
      ))}
    </div>
  );
}

function ClanPageCard({ page }: { page: ClanPageRow }) {
  const { sponsor } = page;
  const hiddenBecause = page.isClanBlocked
    ? "This clan is blocked"
    : !sponsor
      ? "Whoever paid for it deleted their profile"
      : !page.isSponsorInClan
        ? `${sponsor} paid for it, and isn't in this clan anymore`
        : page.hasFreeClanPerks
          ? null
          : page.patreonTier !== "clan"
            ? `${sponsor} paid for it, and has no clan support right now`
            : page.isPatreonForThis
              ? null
              : `${sponsor} uses their Patreon for another clan now`;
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
          {page.owner ? `Run by ${page.owner}` : "Not claimed"}, with{" "}
          {page.memberCount} {page.memberCount === 1 ? "member" : "members"} on
          RuneProfile
        </p>
        {hiddenBecause ? (
          <p className="text-destructive">
            {hiddenBecause}, so the page is hidden.
          </p>
        ) : (
          <p className="text-muted-foreground">
            {page.hasFreeClanPerks
              ? `Free clan perks of ${sponsor}`
              : `Paid for by the Patreon of ${sponsor}`}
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
        clanId={page.clanId}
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
