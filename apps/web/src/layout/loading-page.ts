import type { Html } from "effect/ui/html";

import { LoaderIcon } from "@runeprofile/ui/icons";
import { LoadingNote } from "@runeprofile/ui/skeleton";

/** For a page whose code isn't there yet. Mostly it is before this shows. */
export const LoadingPage = <M>(h: Html.H<M>) =>
  h.div
    .class(
      "flex min-h-svh animate-appear items-center justify-center [animation-delay:300ms] [animation-fill-mode:both]",
    )
    .children(
      LoadingNote(h),
      LoaderIcon(h).class("size-8 animate-spin text-faint-foreground"),
    );
