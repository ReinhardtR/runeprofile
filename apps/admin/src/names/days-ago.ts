import { plural } from "@runeprofile/ui/numbers";

export const daysAgo = (days: number): string =>
  days === 0 ? "today" : `${plural(days, "day")} ago`;
