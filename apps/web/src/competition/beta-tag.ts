import type { Html } from "effect/ui/html";

import { Tag } from "@runeprofile/ui/tag";

export const BETA = "Beta";

export const BetaTag = <M>(h: Html.H<M>) => Tag(h, BETA, "mark");
