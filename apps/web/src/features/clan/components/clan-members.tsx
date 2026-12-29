import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import React from "react";

import { PlayerName } from "~/features/clan/components/player-name";
import { clanMembersQueryOptions } from "~/features/clan/queries";
import { Skeleton } from "~/shared/components/ui/skeleton";

/** Everyone in the clan at once, under their rank. */
export function ClanMembers({ name }: { name: string }) {
  const { data: members, isError } = useQuery(
    clanMembersQueryOptions({ name }),
  );
  const [search, setSearch] = React.useState("");

  if (isError)
    return (
      <p className="py-16 text-center text-sm text-muted-foreground">
        Couldn't load the members. Try again in a bit.
      </p>
    );
  if (!members) return <Skeleton className="h-64 w-full rounded-md" />;

  const term = search.trim().toLowerCase();
  // Already sorted by rank, so the groups are too.
  const ranks = new Map<string, typeof members>();
  for (const member of members) {
    if (!member.username.toLowerCase().includes(term)) continue;
    const { title } = member.clan;
    ranks.set(title, [...(ranks.get(title) ?? []), member]);
  }

  return (
    <>
      <label className="mb-4 flex h-9 items-center gap-x-2 rounded-md border px-3 text-muted-foreground focus-within:border-primary sm:max-w-xs">
        <Search className="size-4 shrink-0" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Find a member"
          aria-label="Find a member"
          className="w-full bg-transparent text-sm text-foreground outline-none"
        />
      </label>
      <div className="divide-y divide-border/60 rounded-md border bg-card">
        {ranks.size === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No member by that name.
          </p>
        )}
        {[...ranks].map(([title, ranked]) => (
          <section
            key={title}
            className="flex gap-x-6 gap-y-2 px-4 py-3 max-sm:flex-col sm:items-baseline"
          >
            <h3 className="w-32 shrink-0 text-xs text-muted-foreground">
              {title}
            </h3>
            <ul className="grid flex-1 grid-cols-2 gap-x-4 gap-y-2.5 md:grid-cols-4 lg:grid-cols-5">
              {ranked.map((member) => (
                <li key={member.username} className="flex min-w-0">
                  <PlayerName
                    username={member.username}
                    perks={member.perks}
                    accountType={member.accountType}
                    rankIcon={member.clan.icon}
                    rankTitle={title}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
