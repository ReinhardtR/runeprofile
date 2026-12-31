import type { MessageLog } from "effect/ui";
import { TestHost } from "effect/ui/testing";

const TOLD = new Set<MessageLog.Entry["_tag"]>([
  "Update",
  "FetchStarted",
  "QueryChanged",
  "CommandInterrupted",
  "CommandDropped",
  "SendDropped",
  "LayerFailed",
  "Failed",
]);
const MAX_LINES = 40;

/** `/App/Page[a]/Tips[]/Tabs[]` becomes `…/Tips[]/Tabs[]`. */
const shorten = (line: string) =>
  line.replace(
    /(?:\/\w+(?:\[[^\]]*\])?)+(?=(?:\/\w+(?:\[[^\]]*\])?){2}(?:[ ,)]|$))/g,
    "…",
  );

/** What happened last, without what every render does. */
export const shortTimeline = (log: ReadonlyArray<MessageLog.Entry>) => {
  const lines = TestHost.formatTimeline(
    log.filter(({ _tag }) => TOLD.has(_tag)),
  )
    .split("\n")
    .map(shorten);
  const left = lines.length - MAX_LINES;
  return [
    ...(left > 0 ? [`… ${left} lines before this`] : []),
    ...lines.slice(-MAX_LINES),
  ].join("\n");
};
