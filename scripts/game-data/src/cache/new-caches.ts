import { Config, Console, Effect, FileSystem, Option } from "effect";

import { CacheMirror } from "./cache-mirror.ts";
import { readMarker, writeMarker } from "./markers.ts";
import { OpenRs2 } from "./open-rs2.ts";

const DISK_STORE_MARKER = "last-processed-cache";
const MIRROR_MARKER = "last-processed-data-commit";

/** What the later steps of a GitHub workflow can use. */
const setOutputs = Effect.fnUntraced(function* (
  outputs: Readonly<Record<string, string | number | boolean>>,
) {
  const file = yield* Config.option(Config.String("GITHUB_OUTPUT"));
  if (Option.isNone(file)) return;
  const fs = yield* FileSystem.FileSystem;
  const lines = Object.entries(outputs).map(
    ([name, value]) => `${name}=${value}\n`,
  );
  yield* fs.writeFileString(file.value, lines.join(""), { flag: "a" });
});

const describe = (last: string | number | undefined, isForced: boolean) =>
  `last processed: ${last ?? "none"}${isForced ? ", forced" : ""}`;

/** Icons need a disk store, and only OpenRS2 has those. */
export const checkDiskStore = Effect.fn("checkDiskStore")(function* ({
  isForced,
  downloadTo,
}: {
  readonly isForced: boolean;
  readonly downloadTo: Option.Option<string>;
}) {
  const openRs2 = yield* OpenRs2;
  const latest = yield* openRs2.latest;
  const { id: last } = yield* readMarker(DISK_STORE_MARKER);
  const isNew = isForced || latest.id !== last;
  yield* Console.log(
    `Latest cache: ${latest.id} (${latest.timestamp}), ${describe(last, isForced)}`,
  );

  let folder = "";
  if (isNew && Option.isSome(downloadTo)) {
    folder = yield* openRs2.download(latest, downloadTo.value);
    yield* Console.log(`Cache extracted to ${folder}`);
  }
  yield* setOutputs({ new: isNew, cache_id: latest.id, cache_dir: folder });
});

export const recordDiskStore = Effect.fn("recordDiskStore")(function* (
  id: number,
) {
  yield* writeMarker(DISK_STORE_MARKER, { id });
  yield* Console.log(`Recorded cache ${id} as processed.`);
});

export const checkMirror = Effect.fn("checkMirror")(function* ({
  isForced,
}: {
  readonly isForced: boolean;
}) {
  const latest = yield* (yield* CacheMirror).latest;
  const { sha: last } = yield* readMarker(MIRROR_MARKER);
  const isNew = isForced || latest.sha !== last;
  yield* Console.log(
    `Latest commit: ${latest.sha} (${latest.message.split("\n")[0]}), ${describe(last, isForced)}`,
  );
  yield* setOutputs({ new: isNew, commit_sha: latest.sha });
});

export const recordMirror = Effect.fn("recordMirror")(function* (sha: string) {
  yield* writeMarker(MIRROR_MARKER, { sha });
  yield* Console.log(`Recorded commit ${sha} as processed.`);
});
