import { Link, useNavigate } from "@tanstack/react-router";

import { Button } from "~/shared/components/ui/button";

/** For a name nobody made a profile with. */
export function ProfileNotFound({ username }: { username: string }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-y-4 items-center justify-center min-h-screen">
      <p className="text-2xl text-primary-foreground">Account not found.</p>
      <p className="text-muted-foreground text-center">
        No profile found for{" "}
        <span className="text-secondary-foreground">{username}</span>
        . Make sure you have updated your profile using the plugin.
        <br />
        If needed you can follow the guide{" "}
        <Link to="/info/guide" className="text-secondary-foreground underline">
          here
        </Link>
        .
      </p>
      <p className="max-w-md px-4 text-sm text-muted-foreground text-center">
        Recently changed your name? Log in with the plugin on to update it. If
        your new name was used by another account, your profile can stay under
        your old name until we confirm the change.
      </p>
      <Button onClick={() => navigate({ to: "/" })}>Home Teleport</Button>
    </div>
  );
}
