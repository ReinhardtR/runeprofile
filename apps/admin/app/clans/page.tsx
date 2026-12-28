import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

import { ActionButton } from "./ActionButton";
import { BlockClanForm } from "./BlockClanForm";
import {
  type ClaimRow,
  type ClanRow,
  approveClaim,
  denyClaim,
  forgetClaim,
  getClaims,
  getClans,
  removeClanOwner,
  unblockClan,
} from "./actions";

export const dynamic = "force-dynamic";

const formatDate = (date: string) => new Date(`${date}Z`).toUTCString();

export default async function ClansPage() {
  const [claims, clans] = await Promise.all([getClaims(), getClans()]);
  const pending = claims.filter((claim) => claim.status === "pending").length;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Clans</h1>
      <p className="text-sm text-muted-foreground">
        Owners claim their clan and pick staff. A claim is approved by itself
        when enough members back it up, the rest waits here.{" "}
        <span className="font-medium text-foreground">{pending}</span> waiting.
      </p>
      {claims.map((claim) => (
        <ClaimCard key={claim.accountId + claim.clanName} claim={claim} />
      ))}
      <h2 className="text-lg font-semibold">Run by someone, or blocked</h2>
      <BlockClanForm />
      {clans.map((clan) => (
        <ClanCard key={clan.id} clan={clan} />
      ))}
    </div>
  );
}

function ClaimCard({ claim }: { claim: ClaimRow }) {
  const { accountId, clanId, clanName, username, evidence, status } = claim;
  const against = [
    !claim.isGameOwner &&
      `${username} isn't the owner in the game anymore, so this can't be approved.`,
    evidence.disagree > 0 &&
      `${evidence.disagree} members say someone else is the owner.`,
    evidence.otherOwners.length > 0 &&
      `Also says to be the owner: ${evidence.otherOwners.join(", ")}.`,
    claim.currentOwner &&
      `${claim.currentOwner} has this clan now. Approving takes it away.`,
    !evidence.isKnownPlayer &&
      "This profile is new, or got its name in the last 30 days.",
  ].filter((reason) => reason !== false && reason !== null);
  return (
    <Card className="flex-row flex-wrap items-start gap-6 p-4">
      <div className="min-w-60 flex-1 space-y-1 text-sm">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <SiteLink path={`clan/${encodeURIComponent(clanName)}`}>
            {clanName}
          </SiteLink>
          <Badge variant={status === "pending" ? "default" : "outline"}>
            {status}
          </Badge>
        </h3>
        <p>
          Claimed by{" "}
          <SiteLink path={encodeURIComponent(username)}>{username}</SiteLink>,
          last synced {formatDate(claim.lastSync)}, on RuneProfile since{" "}
          {formatDate(claim.profileSince)}
        </p>
        <p className="text-muted-foreground">
          {evidence.agree} of {claim.memberCount} members confirm it. Only
          recent syncs of profiles older than 30 days count, from plugin
          versions that send the owner.
        </p>
        {claim.renamedFrom && (
          <p>
            Their game says {claim.renamedFrom} was renamed to this. Approving
            moves its page and staff here.
          </p>
        )}
        {against.map((reason) => (
          <p key={reason} className="text-destructive">
            {reason}
          </p>
        ))}
      </div>
      <div className="flex gap-2">
        {claim.isGameOwner && (
          <ActionButton
            variant="default"
            question={
              against.length > 0
                ? `Hand ${clanName} to ${username}? ${against.join(" ")}`
                : undefined
            }
            action={approveClaim.bind(null, accountId, clanName)}
          >
            Approve
          </ActionButton>
        )}
        {status === "pending" ? (
          <ActionButton action={denyClaim.bind(null, accountId, clanId)}>
            Turn down
          </ActionButton>
        ) : (
          <ActionButton action={forgetClaim.bind(null, accountId, clanId)}>
            Allow again
          </ActionButton>
        )}
      </div>
    </Card>
  );
}

function ClanCard({ clan }: { clan: ClanRow }) {
  return (
    <Card className="flex-row flex-wrap items-start gap-6 p-4">
      <div className="min-w-60 flex-1 space-y-1 text-sm">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <SiteLink path={`clan/${encodeURIComponent(clan.name)}`}>
            {clan.name}
          </SiteLink>
          {clan.blockedAt && <Badge variant="destructive">blocked</Badge>}
        </h3>
        <p>
          {clan.owner
            ? `Claimed by ${clan.owner}${clan.claimedAt ? ` on ${formatDate(clan.claimedAt)}` : ""}`
            : "Not claimed"}
        </p>
        <p className="text-muted-foreground">
          Staff: {clan.staff.join(", ") || "nobody"}
          {clan.oldNames.length > 0 && `. Was ${clan.oldNames.join(", ")}`}
        </p>
      </div>
      <div className="flex gap-2">
        {clan.owner && (
          <ActionButton
            question={`Take ${clan.name} from ${clan.owner}? They can claim it again, unless you block the clan.`}
            action={removeClanOwner.bind(null, clan.id)}
          >
            Remove owner
          </ActionButton>
        )}
        {clan.blockedAt && (
          <ActionButton action={unblockClan.bind(null, clan.id)}>
            Unblock
          </ActionButton>
        )}
      </div>
    </Card>
  );
}

const SiteLink = ({
  path,
  children,
}: {
  path: string;
  children: React.ReactNode;
}) => (
  <a
    href={`https://runeprofile.com/${path}`}
    target="_blank"
    rel="noreferrer"
    className="font-medium hover:underline"
  >
    {children}
  </a>
);
