import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Info } from "lucide-react";
import React from "react";

import { MAX_PATREON_PROFILES } from "@runeprofile/runescape";

import { Customization, replacePatreonProfile } from "~/core/api";
import {
  customizeSessionQueryOptions,
  getErrorMessage,
} from "~/features/supporter/customize-session";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "~/shared/components/ui/alert";
import { Button } from "~/shared/components/ui/button";

/** Goes under a connect button, to say what connecting is for. */
export function SupporterNote({ children }: { children: React.ReactNode }) {
  return (
    <Alert variant="info" role="note" className="px-3.5 pb-3.5">
      <Info />
      <AlertTitle>Patreon supporter feature</AlertTitle>
      <AlertDescription>
        <p>{children}</p>
      </AlertDescription>
    </Alert>
  );
}

/** Which profiles a Patreon is on, and a way to take it off this one. */
export function ConnectedPatreon({
  username,
  patreon,
  isBusy,
  onDisconnect,
}: {
  username: string;
  patreon: NonNullable<Customization["patreon"]>;
  isBusy: boolean;
  onDisconnect: () => void;
}) {
  const { otherProfiles } = patreon;
  const free = MAX_PATREON_PROFILES - 1 - otherProfiles.length;
  return (
    <div className="flex justify-between gap-x-4 text-xs text-muted-foreground">
      <p>
        Patreon connected to {[username, ...otherProfiles].join(" and ")}.
        {free > 0 &&
          " It covers one more account. Open this page from the plugin on that account to connect it."}
      </p>
      <button
        type="button"
        disabled={isBusy}
        onClick={onDisconnect}
        aria-label={`Disconnect Patreon from ${username}`}
        className="shrink-0 cursor-pointer self-start hover:underline"
      >
        Disconnect
      </button>
    </div>
  );
}

/** For when the Patreon already covers as many profiles as it can. */
export function ReplaceChoice({
  username,
  options,
}: {
  username: string;
  options: string[];
}) {
  const queryClient = useQueryClient();
  const { queryKey } = customizeSessionQueryOptions();
  const replace = useMutation({
    mutationFn: replacePatreonProfile,
    onSuccess: (result) => {
      queryClient.setQueryData(queryKey, result);
      queryClient.removeQueries({ queryKey: ["profile"] });
      return queryClient.invalidateQueries({ queryKey: ["customize-clan"] });
    },
  });

  return (
    <div className="flex flex-col gap-y-2 rounded-md border border-primary p-3">
      <p>
        Your Patreon already covers {options.join(" and ")}. Which one should{" "}
        {username} replace? That one loses its supporter perks. Its look is kept
        for if you switch back.
      </p>
      {options.map((option) => (
        <Button
          key={option}
          variant="outline"
          disabled={replace.isPending}
          onClick={() => replace.mutate({ username, replace: option })}
        >
          Replace {option}
        </Button>
      ))}
      <Button
        variant="ghost"
        disabled={replace.isPending}
        onClick={() =>
          queryClient.setQueryData(
            queryKey,
            (session) => session && { ...session, replaceOneOf: null },
          )
        }
      >
        Keep it as it is
      </Button>
      {replace.error && (
        <p role="alert" className="text-destructive">
          {getErrorMessage(replace.error)}
        </p>
      )}
    </div>
  );
}
