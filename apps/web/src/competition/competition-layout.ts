import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { LoadingNote, Skeleton } from "@runeprofile/ui/skeleton";

import { containerClass } from "../layout/container.ts";
import { Footer } from "../layout/footer.ts";
import { Header } from "../layout/header.ts";

export const CompetitionLayout = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  content: C,
) =>
  h.div.children(
    Header(h, {}),
    h.main.class(containerClass, "min-h-svh pt-6 pb-16").children(content),
    Footer(h),
  );

export const LoadingCompetition = <M>(h: Html.H<M>) =>
  h.div
    .class("flex flex-col gap-y-5")
    .children(
      LoadingNote(h),
      Skeleton(h).class("h-14 w-72 max-w-full"),
      Skeleton(h).class("h-44"),
      Skeleton(h).class("h-120"),
    );
