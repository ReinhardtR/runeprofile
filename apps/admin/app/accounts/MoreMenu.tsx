"use client";

import { toggleForceResync } from "@/app/accounts/actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Activity,
  Ban,
  LoaderCircle,
  MoreHorizontal,
  Package,
  RefreshCw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { BanDialog } from "./BanDialog";
import { DeleteDialog } from "./DeleteDialog";

export function MoreMenu({
  id,
  username,
  forceResync,
  isBanned,
  searchQuery,
}: {
  id: string;
  username: string;
  forceResync: boolean;
  isBanned: boolean;
  searchQuery?: string;
}) {
  const [isBanOpen, setIsBanOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isResyncQueued, setIsResyncQueued] = useState(forceResync);
  const [isSaving, setIsSaving] = useState(false);

  const toggleResync = async () => {
    setIsSaving(true);
    try {
      setIsResyncQueued((await toggleForceResync(id)).forceResync);
    } catch (error) {
      console.error("Failed to toggle resync:", error);
      toast.error(`Could not change the resync for ${username}`);
    } finally {
      setIsSaving(false);
    }
  };

  const account = `/accounts/${encodeURIComponent(id)}`;
  const from = searchQuery ? `?from=${encodeURIComponent(searchQuery)}` : "";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={`More for ${username}`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href={`${account}/activities${from}`}>
              <Activity />
              Activities
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`${account}/items${from}`}>
              <Package />
              Items
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isSaving}
            onSelect={toggleResync}
            title="The next profile update sends all data again"
          >
            <RefreshCw />
            {isResyncQueued ? "Cancel resync" : "Queue a full resync"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {!isBanned && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setIsBanOpen(true)}
            >
              <Ban />
              Ban
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setIsDeleteOpen(true)}
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {isSaving ? (
        <LoaderCircle className="h-3 w-3 animate-spin" />
      ) : (
        isResyncQueued && (
          <span className="text-xs text-muted-foreground">Resync queued</span>
        )
      )}
      <BanDialog
        id={id}
        username={username}
        open={isBanOpen}
        setOpen={setIsBanOpen}
      />
      <DeleteDialog
        id={id}
        username={username}
        open={isDeleteOpen}
        setOpen={setIsDeleteOpen}
      />
    </>
  );
}
