// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest";
import { Effect, Exit, Scope } from "effect";
import { BrowserHost } from "effect/ui/html";
import { expect, vi } from "vitest";

import { VideoBackground } from "./video-background.ts";

const VIDEO = {
  sources: [{ src: "/loop.mp4", type: "video/mp4" }],
  poster: "/still.webp",
};

it.live("stops its download when someone goes to another page", () =>
  Effect.gen(function* () {
    const play = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockResolvedValue();
    const sourcesAtLoad: Array<number> = [];
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(function (
      this: HTMLMediaElement,
    ) {
      sourcesAtLoad.push(this.children.length);
    });
    const container = document.createElement("div");
    document.body.replaceChildren(container);

    const page = yield* Scope.make();
    yield* BrowserHost.mountEffect(VideoBackground, VIDEO, container).pipe(
      Scope.provide(page),
    );
    yield* Effect.promise(() => vi.waitFor(() => expect(play).toBeCalled()));
    assert.deepStrictEqual(sourcesAtLoad, []);

    yield* Scope.close(page, Exit.void);
    assert.deepStrictEqual(sourcesAtLoad, [0]);
  }),
);
