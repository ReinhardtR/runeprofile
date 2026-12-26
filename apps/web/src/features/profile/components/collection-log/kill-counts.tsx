import { Share } from "~/features/profile/components/collection-log/log-item";
import { DetailList } from "~/shared/components/osrs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import { cn, numberWithDelimiter } from "~/shared/utils";

export type KillCount = {
  label: string;
  /** Null when the player isn't on the hiscores for it. */
  count: number | null;
  shares?: Share[];
};

const formatCount = (count: number | null) =>
  count === null ? "?" : numberWithDelimiter(count);

export function KillCounts({ killCounts }: { killCounts: KillCount[] }) {
  return killCounts.map(({ label, count, shares }) => {
    const line = (
      <p key={label} className={cn(shares && "w-fit cursor-default")}>
        {label}:{" "}
        <span className={count === null ? "text-osrs-gray" : "text-osrs-white"}>
          {formatCount(count)}
        </span>
      </p>
    );
    if (!shares) return line;

    return (
      <Tooltip key={label}>
        <TooltipTrigger asChild>{line}</TooltipTrigger>
        <TooltipContent>
          <DetailList
            rows={[
              { label, value: formatCount(count) },
              ...shares.map((share) => ({
                label: share.username,
                value: formatCount(share.count),
              })),
            ]}
          />
        </TooltipContent>
      </Tooltip>
    );
  });
}
