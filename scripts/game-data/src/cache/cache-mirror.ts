import { Array, Config, Context, Effect, Layer, Option, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { SourceError, asSourceError } from "../platform/source-error.ts";

const Commit = Schema.Struct({
  sha: Schema.String,
  commit: Schema.Struct({ message: Schema.String }),
});

export interface MirrorCommit {
  readonly sha: string;
  readonly message: string;
}

const SOURCE = "abextm/osrs-cache";

/** Follows the game within minutes, but isn't the disk store icons need. */
export class CacheMirror extends Context.Service<
  CacheMirror,
  {
    readonly latest: Effect.Effect<MirrorCommit, SourceError>;
    /** Nothing when the mirror doesn't have the file. */
    readonly file: (
      commit: string,
      name: string,
    ) => Effect.Effect<Option.Option<Uint8Array>, SourceError>;
  }
>()("runeprofile/CacheMirror") {
  static readonly layer = Layer.effect(
    CacheMirror,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const token = yield* Config.option(Config.Redacted("GITHUB_TOKEN"));

      const latest = HttpClientRequest.get(
        "https://api.github.com/repos/abextm/osrs-cache/commits",
      ).pipe(
        HttpClientRequest.setUrlParams({ sha: "master", per_page: "1" }),
        (request) =>
          Option.match(token, {
            onNone: () => request,
            onSome: (token) => HttpClientRequest.bearerToken(request, token),
          }),
        client.execute,
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Array(Commit))),
        asSourceError(SOURCE),
        Effect.map(Array.head),
        Effect.flatMap(
          Option.match({
            onNone: () =>
              new SourceError({ source: SOURCE, problem: "no commits" }),
            onSome: ({ sha, commit }) =>
              Effect.succeed({ sha, message: commit.message }),
          }),
        ),
        Effect.withSpan("CacheMirror.latest"),
      );

      const file = Effect.fn("CacheMirror.file")(
        function* (commit: string, name: string) {
          const response = yield* client.get(
            `https://raw.githubusercontent.com/${SOURCE}/${commit}/${name}`,
          );
          if (response.status === 404) return Option.none();
          const found = yield* HttpClientResponse.filterStatusOk(response);
          return Option.some(new Uint8Array(yield* found.arrayBuffer));
        },
        (effect) => asSourceError(SOURCE)(effect),
      );

      return CacheMirror.of({ latest, file });
    }),
  );
}
