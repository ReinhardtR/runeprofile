import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlPlay } from "effect/ui/html/testing";
import { Case, TestHost } from "effect/ui/testing";

const files = import.meta.glob<Record<string, Record<string, unknown>>>(
  "../**/*.cases.ts",
  { eager: true },
);
const cases = Object.values(files)
  .flatMap((file) => Object.values(file))
  .flatMap((group) => Object.values(group))
  .filter(Case.isCase);

/** What each has to hold is in check-every-view.ts. */
layer(TestHost.layer(), { buildPerTest: true })("every case", (it) => {
  for (const state of cases) {
    it.effect(state.name, () =>
      Effect.gen(function* () {
        // Each brings its own layer, which their files check.
        yield* HtmlPlay.fromCase(state as Case.Case<Case.AnyComponent>);
        yield* TestClock.adjust("1 second");
        yield* TestHost.settle;
      }),
    );
  }
});
