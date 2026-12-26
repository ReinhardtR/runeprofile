import React from "react";

import {
  NAME_EFFECT_COLORS,
  NameEffect,
  nameGradient,
} from "@runeprofile/runescape";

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
