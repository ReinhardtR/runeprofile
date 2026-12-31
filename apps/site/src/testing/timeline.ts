import { AsyncResult } from "effect/reactivity";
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

/** Whether it worked. Effect wraps that and leaves it out of the timeline. */
const answerOf = ({ result }: MessageLog.QueryChanged) =>
  Object.values(Object(result))
    .map((inside) => Reflect.get(Object(inside), "result"))
    .find(AsyncResult.isAsyncResult)?._tag;

/** What happened last, without what every render does. */
export const shortTimeline = (log: ReadonlyArray<MessageLog.Entry>) => {
  const answers = new Map<string, string>();
  for (const entry of log) {
    if (entry._tag !== "QueryChanged") continue;
    answers.set(`#${entry.seq}`, ` ${entry.name}: ${answerOf(entry)}`);
  }
  const lines = TestHost.formatTimeline(
    log.filter(({ _tag }) => TOLD.has(_tag)),
  )
    .split("\n")
    .map((line) => {
      const [seq = ""] = line.trim().split(" ");
      return shorten(line) + (answers.get(seq) ?? "");
    });
  const left = lines.length - MAX_LINES;
  return [
    ...(left > 0 ? [`… ${left} lines before this`] : []),
    ...lines.slice(-MAX_LINES),
  ].join("\n");
};
