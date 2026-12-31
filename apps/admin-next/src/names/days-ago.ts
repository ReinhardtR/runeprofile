import { withCommas } from "@runeprofile/ui/numbers";

export const daysAgo = (days: number): string =>
  days === 0
    ? "today"
    : `${withCommas(days)} ${days === 1 ? "day" : "days"} ago`;
