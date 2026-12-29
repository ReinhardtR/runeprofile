import { Card } from "@/components/ui/card";

import { BansTable } from "./BansTable";
import { RefusedTable } from "./RefusedTable";
import { getBans, getRefusedProfiles } from "./actions";

export const dynamic = "force-dynamic";

export default async function BansPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const [bans, refused] = await Promise.all([getBans(), getRefusedProfiles()]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Bans</h1>
      <Card className="gap-4 p-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">
            Refused, not banned ({refused.length})
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            New profiles with data the real game can&apos;t produce. They get
            their profile as soon as they sync normal data. If they keep trying
            for a week and the hiscores never knew the name, they are banned.
          </p>
        </div>
        {refused.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody right now.</p>
        ) : (
          <RefusedTable rows={refused} />
        )}
      </Card>
      <Card className="gap-4 p-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Banned ({bans.length})</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            The API refuses these accounts and their profile is off the site.
            Ban someone from the menu on the Accounts page.
          </p>
        </div>
        {bans.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody.</p>
        ) : (
          <BansTable key={q} rows={bans} initialFilter={q} />
        )}
      </Card>
    </div>
  );
}
