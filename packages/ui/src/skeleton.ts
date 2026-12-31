import type { Html } from "effect/ui/html";

/** The shape of what is on its way. Give it a size. */
export const Skeleton = <M>(h: Html.H<M>) =>
  h.div.class("animate-pulse rounded-control bg-muted");

/** Tells a screen reader what the skeletons around it tell everyone else. */
export const LoadingNote = <M>(h: Html.H<M>) =>
  h.p.attr("role", "status").class("sr-only").children("Loading");
