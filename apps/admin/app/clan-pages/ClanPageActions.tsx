"use client";

import { Button } from "@/components/ui/button";
import { useState } from "react";
import { toast } from "sonner";

import {
  type ClanPageRow,
  approveClanPage,
  blockClanPage,
  unblockClanPage,
} from "./actions";

export function ClanPageActions({
  clanId,
  clanName,
  status,
  updatedAt,
}: Pick<ClanPageRow, "clanId" | "clanName" | "status" | "updatedAt">) {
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
      {status === "pending" && (
        <Button
          size="sm"
          disabled={isBusy}
          onClick={() => run(() => approveClanPage(clanId, updatedAt))}
        >
          Approve
        </Button>
      )}
      {status === "blocked" && (
        <Button
          size="sm"
          variant="outline"
          disabled={isBusy}
          onClick={() => run(() => unblockClanPage(clanId))}
        >
          Allow again
        </Button>
      )}
      {status !== "blocked" && (
        <Button
          size="sm"
          variant="outline"
          disabled={isBusy}
          onClick={() => {
            const question = `Block ${clanName}? This deletes its logo, banner and links, and nobody can change it anymore.`;
            if (confirm(question)) run(() => blockClanPage(clanId));
          }}
        >
          {status === "pending" ? "Turn down" : "Block"}
        </Button>
      )}
    </div>
  );
}
