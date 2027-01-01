import type { Queue } from "../routes.ts";

/** What can wait, in words. */
export const QUEUES: Record<
  Queue,
  {
    readonly title: string;
    /** Of one of them. */
    readonly kind: string;
    readonly hint: string;
  }
> = {
  names: {
    title: "Names",
    kind: "Name",
    hint: "They go to who wants them by themselves, once the other one hasn't synced for 30 days and they sync again.",
  },
  "clan-claims": {
    title: "Clan claims",
    kind: "Clan claim",
    hint: "Someone says they own a clan, and its members don't settle it. Five who agree and nobody who doesn't is enough without you. So is a month in which nobody says it's someone else's.",
  },
  "clan-pages": {
    title: "Clan pages",
    kind: "Clan page",
    hint: "The first page of a clan shows once you approve it, and so does the first change under another owner. Later changes show right away.",
  },
  refused: {
    title: "Refused",
    kind: "Refused",
    hint: "Their first sync has data that the real game can't produce.",
  },
  items: {
    title: "Items",
    kind: "Items",
    hint: "They have items here that aren't in their collection log in the game. The first hundred.",
  },
  activities: {
    title: "Double",
    kind: "Double",
    hint: "The same thing was saved more than once in the last 30 days. The search looks at who synced in that time. It takes a few minutes, so it only starts when you ask.",
  },
};
