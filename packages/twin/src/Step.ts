import { Schema } from "effect";

/** What our worker has to know before the API gets a request. */
export interface Step {
  /** Null to leave the clock where it is. */
  readonly now: number | null;
  /** Where to go on counting from, for new ids. */
  readonly ids: number;
  /** Another one empties the edge cache. */
  readonly caching: string;
  /** To run a cron trigger instead of the request. */
  readonly cron: string | null;
  /** Sent as GET, as an answer to HEAD can't carry what we want to know. */
  readonly isHead: boolean;
}

/** The names of what an API gets from Cloudflare, by what we write down of it. */
export interface Bindings {
  readonly kv: ReadonlyArray<string>;
  readonly buckets: ReadonlyArray<string>;
  readonly limits: ReadonlyArray<string>;
}

const Metadata = Schema.Unknown;

export const Note = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("kv put"),
    key: Schema.String,
    value: Schema.String,
    seconds: Schema.NullOr(Schema.Finite),
    metadata: Metadata,
  }),
  Schema.Struct({ kind: Schema.Literal("kv delete"), key: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("file put"),
    key: Schema.String,
    bytes: Schema.NullOr(Schema.String),
    metadata: Metadata,
    options: Schema.Array(Schema.String),
  }),
  Schema.Struct({ kind: Schema.Literal("file delete"), key: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("rate limit"),
    name: Schema.String,
    key: Schema.String,
    success: Schema.Boolean,
  }),
  Schema.Struct({ kind: Schema.Literal("error"), text: Schema.String }),
]);
export type Note = typeof Note.Type;

/** What our worker tells when a request and its background work are done. */
export const Outcome = Schema.Struct({
  status: Schema.Finite,
  headers: Schema.Array(Schema.Tuple([Schema.String, Schema.String])),
  body: Schema.String,
  milliseconds: Schema.Finite,
  notes: Schema.Array(Note),
  ids: Schema.Finite,
});
export type Outcome = typeof Outcome.Type;
