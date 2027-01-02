import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";

import { SiteClient } from "../api/site-client.ts";
import { ApiFake } from "./api-fake.ts";
import { FakeAnswers } from "./fake-answers.ts";

/** What the API does when it breaks. */
export const BROKEN = Symbol("broken");

/** An API that knows these paths, and nothing else. */
export const fakeApi = (answers: Readonly<Record<string, unknown>>) =>
  FakeAnswers(({ pathname }) => {
    if (!Object.hasOwn(answers, pathname)) return undefined;
    const answer = answers[pathname];
    return Effect.sync(() =>
      answer === BROKEN
        ? new Response(null, { status: 500 })
        : Response.json(answer),
    );
  }).pipe(Layer.provideMerge(ApiFake([])));

/** For a page, as those bring some of their queries themselves. */
export const pageOn = <A, E, R>(
  queries: Layer.Layer<A, E, R>,
  answers: Readonly<Record<string, unknown>>,
) =>
  queries.pipe(
    Layer.provideMerge(SiteClient.layer),
    Layer.provideMerge(fakeApi(answers)),
    Layer.provideMerge(KeyValueStore.layerMemory),
  );

/** The queries of a component, for its cases. */
export const queriesOn = <A, E, R>(
  queries: Layer.Layer<A, E, R>,
  answers: Readonly<Record<string, unknown>>,
) =>
  queries.pipe(
    Layer.provide(SiteClient.layer),
    Layer.provide(fakeApi(answers)),
  );
