import { NameEffect } from "@runeprofile/runescape";

import "~/features/supporter/supporter.css";
import { cn } from "~/shared/utils";

/** A player's name, in the effect they picked. */
export function StyledName({
  username,
  effect,
  className,
}: {
  username: string;
  effect?: NameEffect;
  className?: string;
}) {
  if (!effect) return <span className={className}>{username}</span>;
  if (effect === "wave")
    return (
      <span className={cn("name-effect-wave text-osrs-yellow", className)}>
        <span className="sr-only !animate-none">{username}</span>
        {[...username].map((letter, index) => (
          <span
            key={index}
            aria-hidden
            style={{ animationDelay: `${index * 0.09}s` }}
          >
            {letter}
          </span>
        ))}
      </span>
    );
  return (
    <span className={cn("name-effect", `name-effect-${effect}`, className)}>
      {username}
    </span>
  );
}
