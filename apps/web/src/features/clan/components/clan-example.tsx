import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React from "react";

import { ClanSpotlight } from "~/features/clan/components/clan-spotlight";
import { exampleClanQueryOptions } from "~/features/clan/queries";
import { buttonVariants } from "~/shared/components/ui/button";
import { cn } from "~/shared/utils";

/** Shown while loading. The API decides which clan it really is. */
const PLACEHOLDER_NAME = "The Pax";

/** A real clan's spotlight, loaded once the visitor scrolls near it. */
export function ClanExample({ className }: { className?: string }) {
  const [ref, isNear] = useIsNear();
  const { data, isError } = useQuery({
    ...exampleClanQueryOptions(),
    enabled: isNear,
  });
  const name = data?.clan.name ?? PLACEHOLDER_NAME;

  // Only once it has been tried, or coming back to the page never tries again.
  if ((isNear && isError) || data?.clan.total === 0) return null;
  return (
    <section
      ref={ref}
      className={cn("mx-auto w-full max-w-[1140px] px-4", className)}
    >
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-2xl font-bold text-secondary-foreground">
            Clans have a page too
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            See the week's best moments and what everyone has been up to.
          </p>
        </div>
        <Link
          to="/clan/$name"
          params={{ name }}
          className={buttonVariants({ variant: "outline" })}
        >
          View {name}
        </Link>
      </div>
      <ClanSpotlight
        name={name}
        clan={data?.clan}
        moments={data?.moments}
        heading="h3"
      />
    </section>
  );
}

/** Turns true, for good, when the element is about to scroll into view. */
function useIsNear() {
  const ref = React.useRef<HTMLElement>(null);
  const [isNear, setIsNear] = React.useState(false);

  React.useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setIsNear(true);
        observer.disconnect();
      },
      { rootMargin: "300px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return [ref, isNear] as const;
}
