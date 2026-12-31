import { String } from "effect";

/** On the button that confirms, so it isn't called the same as the first. */
export const yes = (label: string): string =>
  `Yes, ${String.uncapitalize(label)}`;
