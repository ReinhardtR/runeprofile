import { Array } from "effect";

import {
  type ActivityThresholdConfig,
  parseThresholdInput,
} from "@runeprofile/runescape/activity-filters";

/** More than that are numbers, not things like "Hard" and "Elite". */
const MAX_NAMED = 21;

/** Takes "750k" and "5m", and names like "Hard". Undefined for the rest. */
export const parseThreshold = (
  { min, max, format }: ActivityThresholdConfig,
  typed: string,
): number | undefined => {
  const value = parseThresholdInput(typed);
  if (value !== undefined || max - min >= MAX_NAMED) return value;
  const name = typed.trim().toLowerCase();
  return Array.range(min, max).find(
    (value) => format(value).toLowerCase() === name,
  );
};

/** What they typed so far comes first, to show how we read it. */
export const suggestThresholds = (
  config: ActivityThresholdConfig,
  typed: string,
): ReadonlyArray<number> => {
  const { min, max, format, suggestions } = config;
  const name = typed.trim().toLowerCase();
  const value = parseThreshold(config, typed);
  const others = suggestions.filter((suggestion) => suggestion !== value);
  const matching = others.filter((suggestion) =>
    format(suggestion).toLowerCase().includes(name),
  );
  return [
    ...(value !== undefined && value >= min && value <= max ? [value] : []),
    ...(matching.length > 0 ? matching : others),
  ];
};
