"use client";

import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useState } from "react";
import { toast } from "sonner";

import { BAN_REASONS } from "@runeprofile/runescape";

import { type BanRow, unbanAccount } from "./actions";

export function BansTable({
  rows,
  initialFilter,
}: {
  rows: BanRow[];
  initialFilter: string;
}) {
  const [filter, setFilter] = useState(initialFilter);
  const term = filter.trim().toLowerCase();
  const shown = rows.filter((row) =>
    [row.username, row.note ?? "", BAN_REASONS[row.reason]].some((text) =>
      text.toLowerCase().includes(term),
    ),
  );
  return (
    <>
      <Input
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder="Name, reason or note"
        aria-label="Filter bans"
        className="max-w-sm"
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Reason</TableHead>
            <TableHead>Profile</TableHead>
            <TableHead>Banned</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((row) => (
            <TableRow key={row.accountId}>
              <TableCell>
                <div className="flex items-center gap-1">
                  <span className="font-medium">{row.username}</span>
                  <CopyButton value={row.accountId} label="id" />
                </div>
              </TableCell>
              <TableCell className="max-w-md whitespace-normal">
                {BAN_REASONS[row.reason]}
                {row.note && (
                  <p className="text-xs text-muted-foreground">{row.note}</p>
                )}
              </TableCell>
              <TableCell>{row.hasProfile ? "Hidden" : "None"}</TableCell>
              <TableCell>
                <time dateTime={`${row.createdAt}Z`} suppressHydrationWarning>
                  {new Date(`${row.createdAt}Z`).toLocaleDateString()}
                </time>
                <p className="text-xs text-muted-foreground">
                  {row.isAutomatic ? "Automatically" : "By you"}
                </p>
              </TableCell>
              <TableCell className="text-right">
                <UnbanButton row={row} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {shown.length === 0 && (
        <p className="text-sm text-muted-foreground">No results.</p>
      )}
    </>
  );
}

function UnbanButton({ row }: { row: BanRow }) {
  const [isBusy, setIsBusy] = useState(false);
  const unban = async () => {
    const next = row.hasProfile
      ? "The profile gets its name back at the next sync."
      : "Their next sync makes a new profile.";
    if (!confirm(`Unban ${row.username}? ${next}`)) return;
    setIsBusy(true);
    try {
      await unbanAccount(row.accountId);
      toast.success(`${row.username} is unbanned`);
    } catch (error) {
      console.error("Failed to unban:", error);
      toast.error(`Could not unban ${row.username}`);
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <Button size="sm" variant="outline" disabled={isBusy} onClick={unban}>
      Unban
    </Button>
  );
}
