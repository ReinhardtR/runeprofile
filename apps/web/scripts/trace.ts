// Opens a page of `pnpm dev` in Chrome, does the steps of `steps.ts`, and prints
// what they caused: messages, what those changed and ran, what was made anew.
//
//   pnpm trace /Example/progress "click:tab=Kills" "click:button=Show all"
//
// A step doesn't wait for what the one before it loads. `< #12` was caused by
// that line, and a line without it by the visitor or the browser.
// QUIET=Moved,Scrolled leaves messages out.
import { NodeRuntime } from "@effect/platform-node";
import { Console, Effect, Layer, Schedule, Schema } from "effect";
import { McpClient, McpProtocol } from "effect/ai";
import { FetchHttpClient } from "effect/http";

import { SITE, browser, doSteps, short } from "./steps.ts";

const { DEVTOOLS_PORT = "4774" } = process.env;
const QUIET = process.env["QUIET"]?.split(",") ?? [];

const { String, Finite, Unknown, optional } = Schema;
const Session = Schema.Struct({
  session: String,
  host: optional(String),
  last: optional(Finite),
});
const Row = Schema.Struct({
  seq: Finite,
  tag: String,
  label: String,
  path: optional(String),
  instance: optional(Finite),
  causedBy: optional(Finite),
});
const Rows = Schema.Struct({ rows: Schema.Array(Row) });
const Values = Schema.Record(String, Unknown);
const Change = Schema.Struct({
  path: Schema.Array(Schema.Union([String, Finite])),
  before: optional(Unknown),
  after: optional(Unknown),
});
const Diff = Schema.Struct({ changes: Schema.Array(Change) });

const isMount = ({ tag }: typeof Row.Type) => tag.endsWith("ounted");
const isSaid = ({ tag, label, path }: typeof Row.Type) =>
  path !== undefined &&
  !/^(PropsChanged|Mount(Started|Ended)|Waiting)$/.test(tag) &&
  !QUIET.includes(label);
const nameOf = ({ path = "", instance = 0 }: typeof Row.Type) =>
  `${/[^/[\]]+(\[[^\]]*\])?$/.exec(path)?.[0].replace("[]", "")}#${instance}`;

const trace = Effect.gen(function* () {
  const [path = "/", ...steps] = process.argv.slice(2);
  const devtools = yield* McpClient.McpClient;
  const tools = yield* devtools.listTools();
  const ask = Effect.fnUntraced(function* <A>(
    name: string,
    result: Schema.Decoder<A>,
    args: Readonly<Record<string, unknown>> = {},
  ) {
    const tool = yield* Effect.fromNullishOr(
      tools.find((tool) => tool.name === name),
    );
    const schema = Schema.Struct({ result: Unknown });
    const answer = yield* devtools.callTool({ tool, schema, arguments: args });
    return yield* Schema.decodeUnknownEffect(result)(answer.result);
  });
  const sessions = ask("list_sessions", Schema.Array(Session)).pipe(
    Effect.map((all) => all.filter(({ host }) => host === "browser")),
  );

  const chrome = yield* browser;
  const page = yield* Effect.tryPromise(() => chrome.newPage());
  const { length } = yield* sessions;
  yield* Effect.tryPromise(() => page.goto(SITE + path));
  const newest = sessions.pipe(
    Effect.flatMap((all) => Effect.fromNullishOr(all.slice(length).at(-1))),
    Effect.retry({ schedule: Schedule.spaced("200 millis"), times: 50 }),
  );
  const { session } = yield* newest;
  const rest = ask("wait", Unknown, { session }).pipe(
    Effect.andThen(Effect.sleep("800 millis")),
  );

  const linesOf = Effect.fnUntraced(function* (row: typeof Row.Type) {
    const { seq, tag, label, causedBy } = row;
    if (isMount(row)) return [`     ${tag} ${nameOf(row)}`];
    const cause = causedBy === undefined ? "" : ` < #${causedBy}`;
    const line = `#${seq} ${nameOf(row)} ${label}${cause}`;
    if (tag !== "Update") return [line];
    // Any of these fails when there is none, or too much of it to send.
    const part = <A>(name: string, schema: Schema.Decoder<A>, none: A) =>
      ask("get_entry", schema, { session, seq, path: [name] }).pipe(
        Effect.orElseSucceed(() => none),
      );
    const { _tag, ...values } = yield* part("message", Values, {});
    const commands = yield* part("commands", Schema.Array(Unknown), []);
    const { changes } = yield* ask("diff_state", Diff, { session, seq }).pipe(
      Effect.orElseSucceed(() => ({ changes: [] })),
    );
    return [
      Object.keys(values).length > 0 ? `${line} ${short(values)}` : line,
      ...changes.map(({ path, before, after }) => {
        const where = ["model", ...path].join(".");
        return `     ${where}: ${short(before, 60)} -> ${short(after, 60)}`;
      }),
      ...commands.map((command) => `     runs ${short(command)}`),
    ];
  });

  yield* rest;
  const { last: after = 0 } = yield* newest;
  yield* doSteps(page, steps);
  yield* rest;
  const query = { session, after, limit: 500 };
  const { rows } = yield* ask("list_entries", Rows, query);
  const lines: Array<string> = [];
  let previous = "";
  for (const row of rows.filter(isSaid)) {
    const isMore = isMount(row) && row.tag === previous;
    const added = yield* linesOf(row);
    lines.push(...(isMore ? [`${lines.pop()}, ${nameOf(row)}`] : added));
    previous = row.tag;
  }
  yield* Console.log(lines.join("\n") || "Nothing happened.");
});

const Devtools = McpClient.layerHttp({
  name: "trace",
  version: "1",
  url: `http://127.0.0.1:${DEVTOOLS_PORT}/mcp`,
  protocol: McpProtocol.v2025_06_18,
}).pipe(Layer.provide(FetchHttpClient.layer));

trace.pipe(Effect.scoped, Effect.provide(Devtools), NodeRuntime.runMain);
