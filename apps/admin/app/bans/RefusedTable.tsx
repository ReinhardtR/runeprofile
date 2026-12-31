"use client";

import { BanDialog } from "@/app/accounts/BanDialog";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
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

import { FAKE_SIGNS } from "@runeprofile/runescape";

import { type RefusedRow, setRefusedProfileAllowed } from "./actions";

const HISCORES_URL =
  "https://secure.runescape.com/m=hiscore_oldschool/hiscorepersonal?user1=";

export function RefusedTable({ rows }: { rows: RefusedRow[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Sign</TableHead>
          <TableHead>Hiscores</TableHead>
          <TableHead>Tried</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.accountId}>
            <TableCell>
              <div className="flex items-center gap-1">
                <span className="font-medium">{row.username}</span>
                <CopyButton value={row.accountId} label="id" />
              </div>
            </TableCell>
            <TableCell className="whitespace-normal">
              {row.sign ? FAKE_SIGNS[row.sign] : "Unbanned by you"}
            </TableCell>
            <TableCell>
              {row.days > 0 && (
                <a
                  href={`${HISCORES_URL}${encodeURIComponent(row.username)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-dotted underline-offset-2"
                >
                  {row.isOnHiscores ? "Known, with other XP" : "Unknown name"}
                </a>
              )}
            </TableCell>
            <TableCell>
              {row.days > 0 && (
                <>
                  On {row.days} {row.days === 1 ? "day" : "days"}
                  <p
                    className="text-xs text-muted-foreground"
                    suppressHydrationWarning
                  >
                    Last {new Date(`${row.lastRefusedAt}Z`).toLocaleString()}
                  </p>
                </>
              )}
            </TableCell>
            <TableCell>
              <RefusedActions row={row} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function RefusedActions({ row }: { row: RefusedRow }) {
  const [isBusy, setIsBusy] = useState(false);
  const [isBanOpen, setIsBanOpen] = useState(false);
  const toggle = async () => {
    setIsBusy(true);
    try {
      await setRefusedProfileAllowed(row.accountId, !row.isAllowed);
    } catch (error) {
      console.error("Failed to change a refused profile:", error);
      toast.error(`Could not change ${row.username}`);
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <div className="flex items-center justify-end gap-2">
      {row.isAllowed && (
        <span className="text-xs text-muted-foreground">
          Let in at the next sync
        </span>
      )}
      <Button size="sm" variant="outline" disabled={isBusy} onClick={toggle}>
        {row.isAllowed ? "Undo" : "Let in"}
      </Button>
      <Button
        size="sm"
        variant="destructive"
        disabled={isBusy}
        onClick={() => setIsBanOpen(true)}
      >
        Ban
      </Button>
      <BanDialog
        id={row.accountId}
        username={row.username}
        hasProfile={false}
        open={isBanOpen}
        setOpen={setIsBanOpen}
      />
    </div>
  );
}
