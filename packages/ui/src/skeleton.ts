import type { Html } from "effect/ui/html";

export const Skeleton = <M>(h: Html.H<M>) =>
  h.div.class("animate-pulse rounded-control bg-accent");
