"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { ResendChannel } from "@/lib/api-admin.server";
import { cn } from "@/lib/utils";
import { Loader2, Send } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { getResendChannels, resendActivitiesToDiscord } from "./actions";

const MAX_RESEND_ACTIVITIES = 25;

const SKIPPED_MESSAGES = {
  no_activities: "There was nothing to send.",
  too_many_activities: "Too many activities for one card batch.",
  no_watching_channels: "That channel no longer watches this player or clan.",
} as const;

/**
 * Posts the selected activities to one Discord channel again, through the
 * same send path a profile sync uses. Only channels watching the player or
 * their clan are offered, and the API checks that again.
 */
export function ResendToDiscordDialog({
  accountId,
  activityIds,
}: {
  accountId: string;
  activityIds: string[];
}) {
  const [open, setOpen] = useState(false);
  const [channels, setChannels] = useState<ResendChannel[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [channelId, setChannelId] = useState<string | null>(null);
  const [ignoreFilters, setIgnoreFilters] = useState(false);
  const [isLoading, startLoading] = useTransition();
  const [isSending, startSending] = useTransition();

  // Each open starts a channel load; a slow one from an earlier open must
  // not land in the current one.
  const loadId = useRef(0);

  const tooMany = activityIds.length > MAX_RESEND_ACTIVITIES;

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setChannels(null);
    setLoadError(null);
    setChannelId(null);
    setIgnoreFilters(false);
    const id = ++loadId.current;
    startLoading(async () => {
      const result = await getResendChannels(accountId);
      if (id !== loadId.current) return;
      if (!result.ok) {
        setLoadError(result.message);
        return;
      }
      setChannels(result.data);
      if (result.data.length === 1) setChannelId(result.data[0]!.channelId);
    });
  };

  const send = () => {
    if (!channelId) return;
    startSending(async () => {
      const result = await resendActivitiesToDiscord({
        accountId,
        activityIds,
        channelId,
        ignoreFilters,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }

      const { skipped, channels: sent, activitiesNotFound } = result.data;
      if (skipped) {
        toast.error(SKIPPED_MESSAGES[skipped]);
        return;
      }
      const channel = sent[0];
      if (!channel) {
        toast.error("Nothing was sent.");
        return;
      }
      if (channel.error) {
        // Messages before the refused one are already out; resending the
        // whole selection would post those twice.
        toast.error(
          channel.messagesSent > 0
            ? `${channel.messagesSent} ${channel.messagesSent === 1 ? "message was" : "messages were"} posted before Discord refused the next one: ${channel.error}. Check the channel before resending.`
            : `Discord refused the message: ${channel.error}`,
          { duration: 15_000 },
        );
        return;
      }
      if (channel.activityCount === 0) {
        toast.error(
          "The channel's filters hide every selected activity. Turn on “Ignore channel filters” to send them anyway.",
        );
        return;
      }

      const hidden =
        activityIds.length - activitiesNotFound - channel.activityCount;
      toast.success(
        [
          `Sent ${channel.activityCount} ${channel.activityCount === 1 ? "activity" : "activities"} in ${channel.messagesSent} ${channel.messagesSent === 1 ? "message" : "messages"}.`,
          hidden > 0 ? `${hidden} hidden by the channel's filters.` : "",
          activitiesNotFound > 0
            ? `${activitiesNotFound} could not be loaded.`
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      setOpen(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Send className="w-4 h-4 mr-1" />
          Resend to Discord
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Resend to Discord</DialogTitle>
          <DialogDescription>
            Posts {activityIds.length} selected{" "}
            {activityIds.length === 1 ? "activity" : "activities"} to a channel
            that watches this player or their clan, exactly as a profile sync
            would.
          </DialogDescription>
        </DialogHeader>

        {tooMany && (
          <p className="text-sm text-destructive">
            Select at most {MAX_RESEND_ACTIVITIES} activities per resend.
          </p>
        )}

        <div className="space-y-2">
          <Label>Channel</Label>
          {isLoading && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading channels…
            </p>
          )}
          {loadError && <p className="text-sm text-destructive">{loadError}</p>}
          {channels?.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No Discord channel watches this player or their clan.
            </p>
          )}
          {channels && channels.length > 0 && (
            <div className="space-y-1 max-h-64 overflow-y-auto">
              {channels.map((channel) => (
                <button
                  key={channel.channelId}
                  type="button"
                  onClick={() => setChannelId(channel.channelId)}
                  className={cn(
                    "w-full text-left rounded-md border px-3 py-2 text-sm hover:bg-muted/50",
                    channelId === channel.channelId &&
                      "border-primary bg-muted",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {channel.guildName ?? "Unknown server"}
                      {" / "}#{channel.channelName ?? "unknown-channel"}
                    </span>
                    <span className="flex gap-1">
                      {channel.via.map((via) => (
                        <Badge key={via} variant="outline" className="text-xs">
                          {via}
                        </Badge>
                      ))}
                    </span>
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {channel.channelId}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Switch
            id="ignore-filters"
            checked={ignoreFilters}
            onCheckedChange={setIgnoreFilters}
          />
          <Label htmlFor="ignore-filters">Ignore channel filters</Label>
        </div>

        <DialogFooter>
          <Button onClick={send} disabled={!channelId || isSending || tooMany}>
            {isSending && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
            Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
