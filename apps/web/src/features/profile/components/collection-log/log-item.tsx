import { COLLECTION_LOG_ITEMS, type KillCounts } from "@runeprofile/runescape";

import { DropRatesInfo } from "~/features/profile/components/drop-rates-info";
import { OwnedItem } from "~/features/profile/utils/collection-log";
import { ItemIcon } from "~/shared/components/item-icon";
import { DetailList } from "~/shared/components/osrs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import { cn, formatRelativeTime, wikiUrl } from "~/shared/utils";

/** What one group member contributes to a total. Null when unknown. */
export type Share = { username: string; count: number | null };

export function LogItem({
  id,
  owned,
  shares,
  killCounts,
}: {
  id: number;
  owned: OwnedItem | undefined;
  shares?: Share[];
  /** Shows the player's luck next to the drop rates. */
  killCounts?: KillCounts;
}) {
  const name = COLLECTION_LOG_ITEMS[id] ?? "Unknown";
  const quantity = owned?.quantity ?? 0;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          href={wikiUrl(name)}
          target="_blank"
          rel="noreferrer"
          className="relative hover:brightness-125"
        >
          {quantity > 1 && (
            <span className="absolute left-0 top-0 z-10 text-lg text-osrs-yellow">
              {quantity}
            </span>
          )}
          <ItemIcon
            id={id}
            alt={name}
            size={54}
            className={cn("drop-shadow-2xl", !owned && "opacity-30")}
          />
        </a>
      </TooltipTrigger>
      <TooltipContent>
        {shares && shares.length > 0 ? (
          <DetailList
            rows={[
              { label: name, value: quantity },
              ...shares.map(({ username, count }) => ({
                label: username,
                value: count,
              })),
            ]}
          />
        ) : (
          <p className="text-sm font-semibold">{name}</p>
        )}
        {owned?.obtainedAt && (
          <p className="mt-1 text-xs text-muted-foreground">
            Obtained {formatRelativeTime(owned.obtainedAt)}
          </p>
        )}
        <DropRatesInfo
          itemId={id}
          quantity={quantity}
          killCounts={killCounts}
        />
      </TooltipContent>
    </Tooltip>
  );
}
