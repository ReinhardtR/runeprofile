import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { Search } from "lucide-react";
import React from "react";

import Logo from "~/core/assets/misc/logo.png";
import { isSearchDialogOpenAtom } from "~/features/search";
import { Button } from "~/shared/components/ui/button";
import { cn } from "~/shared/utils";

/** The choices on the side, next to what they will look like. */
export function CustomizeLayout({
  problem,
  sidebar,
  children,
}: {
  problem?: string;
  sidebar: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen max-lg:flex-col">
      <TopRow className="bg-card px-5 py-3 lg:hidden" />
      <aside className="flex shrink-0 flex-col gap-y-6 bg-card p-5 text-sm max-lg:order-2 lg:sticky lg:top-0 lg:h-screen lg:w-[320px] lg:overflow-y-auto lg:border-r">
        <TopRow className="max-lg:hidden" />
        {problem && (
          <p
            role="alert"
            className="rounded-md border border-destructive p-3 text-foreground"
          >
            {problem}
          </p>
        )}
        {sidebar}
      </aside>
      <main className="min-w-0 flex-1 overflow-x-clip lg:flex lg:items-center">
        {children}
      </main>
    </div>
  );
}

/** Instead of the site's header, which would sit on top of the profile. */
function TopRow({ className }: { className?: string }) {
  const setIsSearchOpen = useSetAtom(isSearchDialogOpenAtom);
  return (
    <div className={cn("flex items-center justify-between", className)}>
      <Link to="/" className="flex items-center gap-x-2">
        <img src={Logo} alt="" width={42} height={42} />
        <span className="flex flex-col text-lg font-black leading-none tracking-wide">
          <span className="text-primary">RUNE</span>
          <span className="text-secondary-foreground">PROFILE</span>
        </span>
      </Link>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Search for a player"
        onClick={() => setIsSearchOpen(true)}
      >
        <Search className="size-4" />
      </Button>
    </div>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[70vh] w-full flex-col items-center justify-center gap-y-4 text-muted-foreground">
      {children}
    </div>
  );
}
