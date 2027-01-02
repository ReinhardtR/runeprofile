---
name: effect
description: |
  Opinionated guide for building production TypeScript applications with Effect v4. Use when implementing Effect workflows, services, layers, schemas, configuration, schedules, caches, streams, HTTP clients, or tests.
license: MIT
compatibility: Requires Effect v4. Examples are reviewed against the version documented in this repository.
---

# Effect

Use current Effect v4 APIs and the production defaults in this skill. Established project conventions still take precedence unless the task is explicitly changing them.

## Source Rule

Copied from `kitlangton/skills` (MIT, commit 71195e3) and changed for this repository.
Its examples were checked against Effect **4.2.3**. When anything here disagrees with
`node_modules/effect/AGENTS.md`, that file wins.

## RuneProfile Rules

- File names are kebab-case: `Clans` lives in `clans.ts`. Only migrations differ
  (`0001_baseline.ts`), because the Migrator asks for it.
- Services: one `class Clans extends Context.Service<Clans, {...}>()("runeprofile/Clans")`
  with a `static readonly layer`, as in Effect's own docs. No `export * as X` self-exports.
- Data: `Schema.Struct` plus a same-name `interface`. A row schema has only the columns the
  query selects, and lives in the `*-sql.ts` file. The service imports it from there, never
  the other way around.
- SQL: raw `sql` through `SqlSchema`, only in `*-sql.ts` files. Never `sql<Type>`, because
  nothing checks that type. Transactions belong to the service.
- Every query ends in `flow(SqlSchema.findAll({...}), Effect.orDie)`: no caller can do anything
  about a database that is down or a row that isn't what we expect.
- A `*-sql.ts` file exports `make`, an effect that gives the queries of one area. It isn't a
  service: nothing swaps it, tests run on a real Postgres.
- `account.id` never leaves the API: select it only when the service needs it.
- Keep the name of the service where it is used, as Effect's docs do:
  `const activityMessages = yield* ActivityMessages`, then `activityMessages.post(news)`. Never
  `const { post } = yield* ActivityMessages`, and give a function around it a name that says as
  much (`postToDiscord`). Taking plain values out (`const { token } = yield* DiscordBot`) is fine.
- One thing has one word. _Account_ is the row, _player_ the person, _profile_ what the site shows.
  _Activity_ is what a player did, _news_ what we tell on Discord. A _claim_ is on a name.
- Service methods: `Effect.fn("Clans.rename")`. Use `Effect.fnUntraced` in loops and other
  hot paths. Pure rules stay plain functions.
- Expected failures are `Schema.TaggedError`. A broken database is a defect, not a typed error.
- On Workers a database connection belongs to one request. Never keep it in a global layer.
  Services are built once. What belongs to one request (connection, log, background work) is a
  `Context.Reference` that `app.ts` fills in.
- Work after the answer goes through `runInBackground`. It never joins the transaction that
  starts it. When it needs what the transaction saves: `sql.afterCommit(runInBackground(...))`.
- What KV has that we can find out again is read with `orMiss`, and saved in the background.
- Anything that can hang has a time limit. Requests, background work and connecting have one
  already (`failures.ts`, `background.ts`, `request-database.ts`, `kv.ts`), calls to others need
  their own.
- A transaction doesn't start another one, and an answer isn't streamed from the database: the
  connection closes when the background work is done.
- Log with `Effect.logError("What failed", cause)`, never `Console`. Only the line per request
  (`request-log.ts`) has its own shape. An error on its own doesn't say why: `Cause.fail(error)`,
  `Cause.die(defect)`. `log-line.ts` hides secrets in every line, and shortens long ones.
- What goes in and has to come out the same gets a property test: `it.prop(name, [Schema], ...)`.
- Look here before writing or installing: retries and polling `Schedule`, a service that is down
  `persistence/CircuitBreaker`, secrets `Config.Redacted`, body size `HttpIncomingMessage.MaxBodySize`,
  zip and CSV `effect/encoding`, comparing JSON `JsonPatch`, tests of an API `HttpApiTest`.
- Not `Cache` or `PersistedCache` across requests: a request can't wait for the work of another
  one on Workers. Not `HttpMiddleware.rateLimit`: we have Cloudflare's limiters.
- `Effect.runPromise` only in worker entries and UI hosts.

Check these before guessing:

- the nearest `AGENTS.md` and any project-local Effect practices doc
- the project-pinned `effect` package source and version
- current upstream Effect source when the installed package does not answer the question

## Branch Chooser

Read only the branch references that match the task.

- Data models, schemas, brands, variants, optional keys, or decoders: read `references/SCHEMA.md`.
- Services, module surfaces, layers, runtime wiring, errors, `Effect.fn`, or test services: read `references/SERVICES_LAYERS.md`.
- Runtime config, env variables, `ConfigProvider`, or `layerConfig`: read `references/CONFIG.md`.
- Retry, repeat, polling, backoff, jitter, rate-limit-aware policies, or pass loops: read `references/SCHEDULING.md`.
- Memoization, per-key TTL caches, deduplicating concurrent lookups, or request batching: read `references/CACHING.md`.
- Streams, event sources, async iterables, queues/pubsubs, pagination, backpressure, or stream consumers: read `references/STREAMS.md`.
- Outgoing HTTP calls, Effect HttpClient, status handling, or HTTP rate limiting: read `references/HTTP_CLIENTS.md`.
- Effect tests, time, sleeps, concurrency synchronization, or fakes: read `references/TESTING.md`.

If a task spans several branches, read all matching files before editing.

## Core Defaults

- Compose workflows with `Effect.gen(function* () { ... })`.
- Define public service methods and non-trivial internal service methods with `Effect.fn("Domain.operation")`.
- Use `Effect.fnUntraced` only for internal helpers where stack-frame/span metadata is intentionally unnecessary.
- Define services with `Context.Service`.
- Build real service implementations as `static readonly layer = Layer.effect(...)` and return `Clans.of({ ... })`.
- Model records with `Schema.Struct(...)` plus a same-name `interface`.
- Model typed Effect errors with `Schema.TaggedError`.
- Read runtime config through `Config`, not direct `process.env` access in application logic.
- Use `Schedule` for retry, repeat, polling, pacing, and backoff policies.
- Use `Stream` for effectful sources that emit many values over time and need pull, backpressure, interruption, or transformation.
- Prefer Effect HTTP client modules for outgoing HTTP in Effect applications when their typed errors, layers, and client transforms are useful.
- Prefer Effect-aware tests, explicit layers, and deterministic synchronization over sleeps.
- Decode unknown wire input with `Schema.decodeUnknownEffect(...)`; use `schema.makeEffect(...)` for typed constructor input with validation. Reserve throwing `schema.make(...)` for trusted construction, and never use casts to skip validation.

## Quick Selection Guide

- Ordinary object record: `Schema.Struct(...)` plus same-name `interface`.
- Scalar ID/value object: constrained branded schema.
- Internal workflow decision or state: `Data.TaggedEnum<...>` plus `Data.taggedEnum<...>()` constructors and exhaustive `$match`.
- Reusable boundary-crossing tagged variant: `Schema.TaggedStruct(...)` plus same-name `interface`.
- Boundary-crossing tagged union: `Schema.TaggedUnion(...)` with `.cases`, `.guards`, and `.match`.
- External/custom discriminator such as `type`: `Schema.Struct({ type: Schema.tag("variant"), ... })` plus `Schema.toTaggedUnion("type")` when union helpers are needed.
- Expected typed failure: `Schema.TaggedError`.
- Unknown boundary payload: `Schema.decodeUnknownEffect(...)`.
- Service boundary: `Context.Service<Service, Interface>()(...)` with a `static readonly layer` that returns `Clans.of(...)`.
- Public or non-trivial internal service method: `Effect.fn("Domain.operation")`.
- Runtime configuration: `Config` recipes read in layers; override with `ConfigProvider` in tests.
- Event source: `Stream` consumed with `Stream.runForEach(...)` and forked with `Effect.forkScoped` in the owning layer.
- Queue-backed event source: `Queue` for the producer boundary, `Stream.fromQueue(...)` for consumers.
- Broadcast event source: `PubSub` / `Stream.fromPubSub(...)` or `SubscriptionRef` for latest-value state.
- Polling worker: `runPass().pipe(Effect.repeat(Schedule.spaced(...)))`, with typed pass failures handled before repeat.
- Retry transient operation: `Effect.retry(...)` / `Effect.retryOrElse(...)` with a bounded `Schedule`.
- Keyed lookup cache with TTL and concurrent-lookup dedupe: prefer `Cache.make(...)` / exit-aware `Cache.makeWith(...)` when their lifecycle and eviction model fit.
- Memoize a single effect result: `Effect.cached(...)` / `Effect.cachedWithTTL(...)`.
- Batch N keys into one backend call (only when a real batch endpoint exists): `Effect.request(...)` + `RequestResolver`.
- HTTP request in an Effect application: prefer Effect `HttpClient` plus request/response schema decoding.
- HTTP transient retry: `HttpClient.retryTransient(...)`.
- Time-sensitive test: `TestClock`, not real sleeping.
- Concurrent/background test synchronization: `Deferred`, `Queue`, `Latch`, `Ref`, or explicit test hooks.

## Boundary Rules

- Keep HTTP handlers thin: decode input, read context, call services, map typed errors to transport responses.
- Keep business rules in services or domain functions, not transport handlers.
- Wrap HTTP clients, SDKs, CLIs, and external integrations in named effects at adapter boundaries.
- Decode every database row through `SqlSchema`.
- Keep provider/network calls outside authoritative database transactions.
- Catch or retry only when the current boundary has a truthful response.
- Retry only when the operation has proven idempotency.
- Let exhausted failures remain visible unless the boundary has a real fallback.

## Do Nots

- Do not use `as any`, non-null assertions, or unchecked casts to silence Effect typing problems.
- Do not use `Schema.Class` or `Schema.TaggedClass` for plain data.
- Do not hand-roll `_tag` error classes when `Schema.TaggedError` fits.
- Do not use cause-level recovery when typed-error recovery is enough.
- Do not use `Layer.mergeAll(...)` or `provideMerge(...)` as blind make-it-compile tools.
- Do not hide required application authority, credentials, persistence, transports, or external services behind `Context.Reference` defaults.
- Do not add arbitrary `Effect.sleep(...)` to tests when a deterministic synchronization primitive is available.
- Do not hand-roll Map/TTL/prune caches or in-flight dedupe when `effect/Cache` fits.
