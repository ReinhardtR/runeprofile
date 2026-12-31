import {
  Array,
  Clock,
  Duration,
  Effect,
  FileSystem,
  Path,
  Record,
  Schedule,
  Schema,
  Stream,
} from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

/** The site before this one has it too, with the same in it. */
const MANIFEST = "asset-history.json";
const KEPT_FOR = Duration.toMillis("14 days");
/** Cloudflare allows 20,000 files on the free plan. */
const MAX_OLD_FILES = 2000;
/** A struggling site must not hold up the deploy that fixes it. */
const TIME_LIMIT = "90 seconds";

const Manifest = Schema.Struct({
  current: Schema.Array(Schema.String),
  /** By name, when another build replaced it. */
  old: Schema.Record(Schema.String, Schema.Finite),
});
type Manifest = typeof Manifest.Type;

/** What the live site has and this build doesn't, the latest first. */
const missing = (live: Manifest, inBuild: readonly string[], now: number) =>
  [
    ...live.current.map((name): [string, number] => [name, now]),
    ...Record.toEntries(live.old),
  ]
    .filter(
      ([name, replacedAt]) =>
        /^[\w-][\w.-]*$/.test(name) &&
        !inBuild.includes(name) &&
        now - replacedAt < KEPT_FOR,
    )
    .sort(([, one], [, other]) => other - one)
    .slice(0, MAX_OLD_FILES);

/** Adds the files of recent deploys to a build, and what the next one needs. */
export const keepOldFiles = Effect.fnUntraced(function* ({
  client,
  liveSite,
}: {
  readonly client: string;
  /** Nothing when the build isn't for a deploy. */
  readonly liveSite: string | undefined;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const http = yield* HttpClient.HttpClient;
  const now = yield* Clock.currentTimeMillis;
  const assets = path.join(client, "assets");
  const current = yield* fs.readDirectory(assets);

  /** With the body, so a connection that is lost halfway is tried again. */
  const get = (file: string) =>
    http.get(`${liveSite}/${file}`).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap(({ headers, arrayBuffer }) =>
        Effect.map(arrayBuffer, (body) => ({
          isPage: headers["content-type"]?.includes("text/html"),
          body: new Uint8Array(body),
        })),
      ),
      Effect.timeout("15 seconds"),
      Effect.retry({
        while: HttpClient.isTransientError,
        schedule: Schedule.exponential("1 second"),
        times: 2,
      }),
    );

  const readManifest = get(MANIFEST).pipe(
    Effect.map(({ body }) => new TextDecoder().decode(body)),
    Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(Manifest))),
    Effect.tapCause((cause) => Effect.logWarning("No old files", cause)),
    Effect.orElseSucceed((): Manifest => ({ current: [], old: {} })),
  );

  const copy = ([name, replacedAt]: readonly [string, number]) =>
    get(`assets/${name}`).pipe(
      Effect.filterOrFail(({ isPage }) => !isPage),
      Effect.andThen(({ body }) => fs.writeFile(path.join(assets, name), body)),
      Effect.as([name, replacedAt] as const),
      Effect.tapError(() => Effect.logWarning(`Could not keep ${name}`)),
      Effect.option,
    );

  const copyAll = readManifest.pipe(
    Effect.map((live) => Stream.fromIterable(missing(live, current, now))),
    Stream.unwrap,
    Stream.mapEffect(copy, { concurrency: 20, unordered: true }),
    Stream.interruptWhen(Effect.sleep(TIME_LIMIT)),
    Stream.runCollect,
    Effect.map(Array.getSomes),
  );
  const old = liveSite === undefined ? [] : yield* copyAll;
  yield* Effect.log(`Kept ${old.length} files of earlier builds`);

  yield* fs.writeFileString(
    path.join(client, MANIFEST),
    JSON.stringify({ current, old: Record.fromEntries(old) }),
  );
});
