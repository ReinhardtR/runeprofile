import { Timer } from "lucide-react";

import { Profile } from "~/core/api";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/shared/components/ui/popover";
import { cn, formatPersonalBest } from "~/shared/utils";

type PersonalBest = Profile["personalBests"][number];
type PersonalBestTable = Profile["personalBestTables"][number];

export function PersonalBests({
  personalBests,
}: {
  personalBests: PersonalBest[];
}) {
  return personalBests.map(({ label, seconds }) => (
    <p key={label}>
      {label}:{" "}
      <span className="text-osrs-white">{formatPersonalBest(seconds)}</span>
    </p>
  ));
}

/** Personal bests the in-game page doesn't show, tucked behind a button. */
export function ExtraPersonalBests({
  personalBests,
  table,
}: {
  personalBests: PersonalBest[];
  table?: PersonalBestTable;
}) {
  if (personalBests.length === 0 && !table) return null;

  return (
    <Popover>
      <PopoverTrigger
        aria-label="PBs: show personal bests"
        className="flex h-5 cursor-pointer items-center gap-x-1 bg-white/5 px-1 hover:bg-white/20"
      >
        <Timer className="size-4" />
        PBs
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-auto p-2 font-runescape text-xl leading-none text-osrs-orange solid-text-shadow"
      >
        <PersonalBests personalBests={personalBests} />
        {table && <Table table={table} />}
      </PopoverContent>
    </Popover>
  );
}

function Table({ table }: { table: PersonalBestTable }) {
  return (
    <table>
      {table.columns.some(Boolean) && (
        <thead>
          <tr>
            <th />
            {table.columns.map((label) => (
              <th key={label} className="pl-4 text-right font-normal">
                {label}
              </th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>
        {table.rows.map((row) => (
          <tr key={row.label}>
            <th className="whitespace-nowrap text-left font-normal">
              {row.label}
            </th>
            {row.seconds.map((seconds, i) => (
              <td
                key={table.columns[i]}
                className={cn(
                  "pl-4 text-right",
                  seconds === null ? "text-osrs-gray" : "text-osrs-white",
                )}
              >
                {seconds === null ? "-" : formatPersonalBest(seconds)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
