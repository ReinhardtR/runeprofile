import { SKILLS } from "@runeprofile/runescape/skills";
import { formatAmount } from "@runeprofile/ui/numbers";
import { hiscoreIcon, skillIcon } from "@runeprofile/ui/sprites";

const isSkill = (name: string) => SKILLS.includes(name);

export const isOverall = (metrics: ReadonlyArray<string>) =>
  metrics.length === SKILLS.length && metrics.every(isSkill);

/** What is counted: "XP" or "kills". */
export const unitOf = (metrics: ReadonlyArray<string>) =>
  metrics.some(isSkill) ? "XP" : "kills";

export const metricIcon = (name: string) =>
  isSkill(name) ? skillIcon(name.toLowerCase()) : hiscoreIcon(name);

/** In the order they are shown, with all skills together as one. */
export const shownMetrics = (metrics: ReadonlyArray<string>) =>
  isOverall(metrics) ? ["Overall"] : metrics;

/** "Attack, Strength and 3 more" */
export const metricsText = (metrics: ReadonlyArray<string>, most = 3) => {
  const shown = shownMetrics(metrics);
  if (shown.length === 1) return shown.join("");
  const isCut = shown.length > most;
  const named = isCut ? shown.slice(0, most - 1) : shown.slice(0, -1);
  const last = isCut ? `${shown.length - named.length} more` : shown.at(-1);
  return `${named.join(", ")} and ${last}`;
};

/** Behind a number: "XP", "kills", or "kill" for a single one. */
export const unitFor = (gained: number, metrics: ReadonlyArray<string>) => {
  const unit = unitOf(metrics);
  return unit === "kills" && gained === 1 ? "kill" : unit;
};

/** "6.4M XP" or "1 kill" */
export const gainedText = (gained: number, metrics: ReadonlyArray<string>) =>
  `${formatAmount(gained)} ${unitFor(gained, metrics)}`;

/** "1st", "22nd" or "113th" */
export const ordinal = (rank: number) => {
  const isTeen = Math.floor((rank % 100) / 10) === 1;
  const ending = isTeen ? undefined : ["st", "nd", "rd"][(rank % 10) - 1];
  return `${rank}${ending ?? "th"}`;
};
