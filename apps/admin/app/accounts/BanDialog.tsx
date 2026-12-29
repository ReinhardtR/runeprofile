"use client";

import { banAccount } from "@/app/bans/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState } from "react";
import { toast } from "sonner";

import { BAN_REASONS, type BanReason } from "@runeprofile/runescape";

export function BanDialog({
  id,
  username,
  hasProfile = true,
  open,
  setOpen,
}: {
  id: string;
  username: string;
  hasProfile?: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const [reason, setReason] = useState<BanReason>(
    hasProfile ? "abuse" : "private_server",
  );
  const [note, setNote] = useState("");
  const [deletesProfile, setDeletesProfile] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const ban = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsBusy(true);
    try {
      const { error } = await banAccount({
        accountId: id,
        reason,
        note: note.trim() || null,
        deletesProfile,
      });
      if (error) throw new Error(error);
      toast.success(`${username} is banned`);
      setOpen(false);
    } catch (error) {
      console.error("Failed to ban:", error);
      toast.error(`Could not ban ${username}`, {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ban {username}</DialogTitle>
          <DialogDescription>
            {hasProfile
              ? "Their syncs are refused and the profile is off the site until you unban them."
              : "Their syncs are refused until you unban them."}
          </DialogDescription>
        </DialogHeader>
        <form id={`ban-${id}`} onSubmit={ban} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ban-reason">Reason</Label>
            <Select
              value={reason}
              onValueChange={(value) => setReason(value as BanReason)}
            >
              <SelectTrigger id="ban-reason" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(BAN_REASONS).map(([key, label]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ban-note">Note, only for you</Label>
            <Input
              id="ban-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What happened"
            />
          </div>
          {hasProfile && (
            <div className="flex items-start gap-2">
              <Checkbox
                id="ban-delete"
                checked={deletesProfile}
                onCheckedChange={(checked) => setDeletesProfile(!!checked)}
              />
              <div className="space-y-1">
                <Label htmlFor="ban-delete">Also delete the profile</Label>
                <p className="text-xs text-muted-foreground">
                  For fake accounts. This can&apos;t be undone.
                </p>
              </div>
            </div>
          )}
        </form>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={isBusy}>
              Cancel
            </Button>
          </DialogClose>
          <Button
            type="submit"
            form={`ban-${id}`}
            variant="destructive"
            disabled={isBusy}
          >
            {deletesProfile ? "Ban and delete" : "Ban"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
