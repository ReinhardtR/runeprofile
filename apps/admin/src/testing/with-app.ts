import { Effect, Layer, Predicate, type Scope } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { App } from "../app.ts";
import { AppRoute } from "../routes.ts";
import { exampleAnswers } from "./example-answers.ts";

type Answer =
  | {
      readonly json: unknown;
      readonly status?: number;
      readonly seconds?: number;
    }
  | "broken"
  | "slow";
/** The same each time, or by what was sent along. Nothing is an empty one. */
type Answers = Answer | ((body: unknown) => Answer | undefined);

const open = HtmlPlay.make(App, Router.props(AppRoute));

export type Play = Effect.Success<typeof open>;

interface Admin {
  readonly play: Play;
  /** By path, without `/api`. Can be changed on the way. */
  readonly answers: Map<string, Answers>;
  /** What was asked, with what was sent along. */
  readonly asked: Array<{ readonly path: string; readonly body: unknown }>;
  /** Only what isn't a question. */
  readonly done: () => ReadonlyArray<string>;
  readonly url: () => string;
}

export const json = (json: unknown, status = 200): Answer => ({ json, status });
export const refused = (message: string): Answer =>
  json({ _tag: "NotDone", message }, 409);
/** The API may have done it, and the server never heard. */
export const lost: Answer = json(
  { _tag: "MaybeDone", message: "Network connection lost." },
  500,
);
/** Comes this long after it was asked for. */
export const later = (seconds: number, answer: unknown): Answer => ({
  json: answer,
  seconds,
});

/** Either only the name of a group, or one of these in it. */
const QUESTION =
  /^\/[a-z-]+(\/(list|find|search|check|refused|defaults|preview|list-[a-z]+))?$/;

type AnswersByPath = Readonly<Record<string, Answers>>;

/** An API that has the example players, unless `answers` say otherwise. */
export const exampleApi = (more: AnswersByPath = {}) => {
  const asked: Array<{ readonly path: string; readonly body: unknown }> = [];
  const answers = new Map<string, Answers>([
    ...Object.entries(exampleAnswers).map(
      ([path, answer]) => [path, json(answer)] as const,
    ),
    ...Object.entries(more),
  ]);
  const client = HttpClient.make((request, url) => {
    const path = url.pathname.replace("/api", "");
    if (request.headers["x-requested-with"] !== "XMLHttpRequest") {
      return Effect.die(`Cloudflare Access can't answer ${path} with a 401`);
    }
    const { body } = request;
    const sent: unknown =
      body._tag === "Uint8Array"
        ? JSON.parse(new TextDecoder().decode(body.body))
        : null;
    asked.push({ path, body: sent });
    const found = answers.get(path);
    const answer = Predicate.isFunction(found) ? found(sent) : found;
    if (answer === "slow") return Effect.never;
    const isEmpty = answer === undefined || answer === "broken";
    const response = Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        isEmpty
          ? new Response(null, { status: answer === "broken" ? 500 : 204 })
          : Response.json(answer.json, { status: answer.status ?? 200 }),
      ),
    );
    // Waiting for no time at all can hang the test host of Effect UI.
    return isEmpty || answer.seconds === undefined
      ? response
      : Effect.delay(response, `${answer.seconds} seconds`);
  }).pipe(
    HttpClient.mapRequest(HttpClientRequest.prependUrl("http://admin.test")),
  );
  return {
    asked,
    answers,
    layer: Layer.succeed(HttpClient.HttpClient, client),
  };
};

/** Opens an address of the admin. */
export const withApp = <A, E>(
  options: { readonly url: string; readonly answers?: AnswersByPath },
  test: (
    admin: Admin,
  ) => Effect.Effect<A, E, Router.Router | Scope.Scope | TestHost.TestHost>,
) => {
  const { answers, asked, layer } = exampleApi(options.answers);
  const outside = Layer.mergeAll(
    Router.memory({ routes: AppRoute, url: options.url }),
    layer,
  ).pipe(Layer.provideMerge(TestHost.layer()));
  return Effect.gen(function* () {
    const router = yield* Router.Router;
    const play = yield* open;
    yield* TestClock.adjust("1 second");
    return yield* test({
      play,
      answers,
      asked,
      done: () =>
        asked.map(({ path }) => path).filter((path) => !QUESTION.test(path)),
      url: () => router.location().url,
    });
  }).pipe(Effect.scoped, Effect.provide(outside));
};
