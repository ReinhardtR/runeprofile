import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape";

import { OwnedItem } from "~/features/profile/utils/collection-log";
import { ItemIcon } from "~/shared/components/item-icon";
import { DetailList } from "~/shared/components/osrs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import { cn, formatRelativeTime, itemWikiUrl } from "~/shared/utils";

/** What one group member contributes to a total. Null when unknown. */
export type Share = { username: string; count: number | null };

export function LogItem({
  id,
  owned,
  shares,
}: {
  id: number;
  owned: OwnedItem | undefined;
  shares?: Share[];
}) {
  const name = COLLECTION_LOG_ITEMS[id] ?? "Unknown";
  const quantity = owned?.quantity ?? 0;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          href={itemWikiUrl(name)}
          target="_blank"
          rel="noreferrer"
          className="relative flex h-16 w-[72px] items-center justify-center hover:brightness-125"
        >
          {quantity > 1 && (
            <span className="absolute left-0 top-0 z-10 text-osrs-yellow">
              {quantity}
            </span>
          )}
          <ItemIcon
            id={id}
            alt={name}
            size={72}
            className={cn("drop-shadow-solid", !owned && "opacity-30")}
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
      </TooltipContent>
    </Tooltip>
  );
}
