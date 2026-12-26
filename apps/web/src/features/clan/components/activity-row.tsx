import { Link } from "@tanstack/react-router";
import React from "react";

/**
 * A feed row that opens the player's profile. The profile link is laid over the
 * row rather than wrapped around it, since the row can hold wiki links too.
 */
export function ActivityRow({
  username,
  children,
}: {
  username: string;
  children: React.ReactNode;
}) {
  return (
    <div className="group relative mt-3 flex">
      <Link
        to="/$username"
        params={{ username }}
        aria-label={`${username}'s profile`}
        className="absolute inset-0 rounded-md"
      />
      <div className="pointer-events-none relative flex min-h-16 min-w-0 flex-1 flex-row items-center gap-x-2 overflow-hidden rounded-md border bg-card px-4 py-2 group-hover:border-primary lg:h-16 lg:py-0 [&_a]:pointer-events-auto">
        {children}
      </div>
    </div>
  );
}
