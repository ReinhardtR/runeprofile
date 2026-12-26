"use client";

import { Button } from "@/components/ui/button";
import { useState } from "react";
import { toast } from "sonner";

import type { ClanPageStatus } from "@runeprofile/runescape";

import { approveClanPage, blockClanPage } from "./actions";

export function ClanPageActions({
  accountId,
  clanName,
  status,
}: {
  accountId: string;
  clanName: string;
  status: ClanPageStatus;
}) {
  const [isBusy, setIsBusy] = useState(false);
  const run = async (action: () => Promise<unknown>) => {
    setIsBusy(true);
    try {
      await action();
    } catch (error) {
      console.error("Failed to change the clan page:", error);
      toast.error(`Could not change ${clanName}. Reload and look again.`);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="flex gap-2">
      {status !== "approved" && (
        <Button
          size="sm"
          disabled={isBusy}
          onClick={() => run(() => approveClanPage(accountId, clanName))}
        >
          {status === "blocked" ? "Allow again" : "Approve"}
        </Button>
      )}
      {status !== "blocked" && (
        <Button
          size="sm"
          variant="outline"
          disabled={isBusy}
          onClick={() => {
            const question = `Block ${clanName}? This deletes its logo, banner and links, and its owner can't change the page anymore.`;
            if (confirm(question)) run(() => blockClanPage(accountId));
          }}
        >
          {status === "pending" ? "Turn down" : "Block"}
        </Button>
      )}
    </div>
  );
}
