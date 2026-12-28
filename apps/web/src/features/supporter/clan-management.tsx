import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { UserPlus, X } from "lucide-react";
import React from "react";

import { MAX_CLAN_STAFF } from "@runeprofile/runescape";

import { ClanCustomization, claimClan, setClanStaff } from "~/core/api";
import { DISCORD_INVITE_INK } from "~/core/constants";
import { clanMembersQueryOptions } from "~/features/clan";
import { getErrorMessage } from "~/features/supporter/customize-session";
import { Button } from "~/shared/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "~/shared/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/shared/components/ui/popover";

type Management = NonNullable<ClanCustomization["management"]>;

/** Claiming the clan as its owner, and picking who helps to run it. */
export function ClanManagement({
  username,
  clanName,
  management,
  queryKey,
}: {
  username: string;
  clanName: string;
  management: Management;
  /** Where the page keeps what the API answers with. */
  queryKey: readonly unknown[];
}) {
  const { role, canClaim, claim, renamedFrom, isBlocked, staff } = management;
  const queryClient = useQueryClient();
  const onSuccess = (next: ClanCustomization) =>
    queryClient.setQueryData(queryKey, next);
  const claiming = useMutation({ mutationFn: claimClan, onSuccess });
  const picking = useMutation({ mutationFn: setClanStaff, onSuccess });
  const isBusy = useIsMutating() > 0;
  const error = claiming.error ?? picking.error;

  if (isBlocked)
    return (
      <p className="text-muted-foreground">
        {clanName} can't be managed right now. <AskOnDiscord />
      </p>
    );
  if (!role && !canClaim && !claim) return null;
  return (
    <section className="flex flex-col gap-y-3">
      {canClaim && (
        <>
          <p className="text-muted-foreground">
            {renamedFrom
              ? `Did you rename ${renamedFrom} to ${clanName}? It moves over by itself once enough members updated their profile, with its page and staff. Claim it to have us look at it sooner.`
              : `You own ${clanName} in the game. Claim it here to change its page and pick staff who help you run it. Claiming is free.`}
          </p>
          <Button
            disabled={isBusy}
            onClick={() => claiming.mutate({ username })}
          >
            {claiming.isPending ? "Claiming" : `Claim ${clanName}`}
          </Button>
        </>
      )}
      {claim === "pending" && (
        <p className="text-muted-foreground">
          Claim sent in. We'll check that you own {clanName}, because we
          couldn't tell from your members' profiles.
        </p>
      )}
      {claim === "denied" && (
        <p className="text-muted-foreground">
          Your claim on {clanName} was turned down. <AskOnDiscord />
        </p>
      )}
      {role && (
        <>
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Staff</h2>
            {role === "owner" && (
              <span className="text-xs text-muted-foreground">
                {staff.length} of {MAX_CLAN_STAFF}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {role === "owner"
              ? "They can do everything you can here, except change who is staff. They open this page with the button in the RuneProfile plugin."
              : `You are staff of ${clanName}. Only the owner can change who is.`}
          </p>
          {staff.length > 0 && (
            <ul className="flex flex-col divide-y rounded-md border">
              {staff.map((member) => (
                <li
                  key={member.username}
                  className="flex h-9 items-center justify-between gap-x-2 pl-3 pr-1"
                >
                  <span className="truncate">
                    {member.username}
                    {member.username === username && (
                      <span className="text-muted-foreground"> (you)</span>
                    )}
                    {!member.isInClan && (
                      <span className="text-muted-foreground">
                        {" "}
                        left the clan
                      </span>
                    )}
                  </span>
                  {role === "owner" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground"
                      disabled={isBusy}
                      aria-label={`Remove ${member.username} from staff`}
                      onClick={() =>
                        picking.mutate({
                          username,
                          member: member.username,
                          isStaff: false,
                        })
                      }
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {role === "owner" && staff.length < MAX_CLAN_STAFF && (
            <StaffPicker
              clanName={clanName}
              leaveOut={[username, ...staff.map((member) => member.username)]}
              isBusy={isBusy}
              onPick={(member) =>
                picking.mutate({ username, member, isStaff: true })
              }
            />
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {getErrorMessage(error)}
        </p>
      )}
    </section>
  );
}

const AskOnDiscord = () => (
  <>
    <a
      href={DISCORD_INVITE_INK}
      target="_blank"
      rel="noreferrer"
      className="text-secondary-foreground hover:underline"
    >
      Ask on our Discord
    </a>{" "}
    if you think that's wrong.
  </>
);

function StaffPicker({
  clanName,
  leaveOut,
  isBusy,
  onPick,
}: {
  clanName: string;
  leaveOut: string[];
  isBusy: boolean;
  onPick: (member: string) => void;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const members = useQuery({
    ...clanMembersQueryOptions({ name: clanName }),
    enabled: isOpen,
  });
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button variant="secondary" className="gap-x-2" disabled={isBusy}>
          <UserPlus className="size-4" />
          Add staff
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-(--radix-popover-trigger-width) p-0"
        align="start"
      >
        <Command>
          <CommandInput placeholder="Find a member" />
          <CommandList>
            <CommandEmpty>
              {members.isPending
                ? "Loading members"
                : members.isError
                  ? "Could not load the members."
                  : "No member with that name on RuneProfile."}
            </CommandEmpty>
            {members.data
              ?.filter((member) => !leaveOut.includes(member.username))
              .map((member) => (
                <CommandItem
                  key={member.username}
                  value={member.username}
                  onSelect={() => {
                    setIsOpen(false);
                    onPick(member.username);
                  }}
                  className="justify-between"
                >
                  <span className="truncate">{member.username}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {member.clan.title}
                  </span>
                </CommandItem>
              ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
