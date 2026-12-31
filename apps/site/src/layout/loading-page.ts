import type { Html } from "effect/ui/html";

import { LoaderIcon } from "../components/icons.ts";
import { LoadingNote } from "../components/skeleton.ts";

/** For a page whose code isn't there yet. Mostly it is before this shows. */
export const LoadingPage = <M>(h: Html.H<M>) =>
  h.div
    .class(
      "flex min-h-screen items-center justify-center fill-mode-both delay-300 duration-300 animate-in fade-in",
    )
    .children(
      LoadingNote(h),
      LoaderIcon(h).class("size-8 animate-spin text-muted-foreground"),
    );
