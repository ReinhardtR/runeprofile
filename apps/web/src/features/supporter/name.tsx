import React from "react";

import {
  NAME_EFFECT_COLORS,
  NameEffect,
  SupporterBadge,
  nameGradient,
} from "@runeprofile/runescape";

import { Badge } from "~/features/supporter/badge";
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
  return (
    <span
      className={cn("name-effect", className)}
      style={
        {
          "--name-gradient": nameGradient(effect),
          "--name-glow": NAME_EFFECT_COLORS[effect].glow,
        } as React.CSSProperties
      }
    >
      {username}
    </span>
  );
}

/** What the API sends along with a name. Null for anyone who isn't a supporter. */
export type NamePerks = {
  badge: SupporterBadge;
  nameEffect?: NameEffect;
} | null;

/** A name with everything a supporter gets on it. Goes in a flex row. */
export function SupporterName({
  username,
  perks,
  badgeSize = 14,
  className,
}: {
  username: string;
  perks?: NamePerks;
  badgeSize?: number;
  className?: string;
}) {
  return (
    <>
      <StyledName
        username={username}
        effect={perks?.nameEffect}
        className={className}
      />
      {perks && <Badge badge={perks.badge} size={badgeSize} />}
    </>
  );
}
