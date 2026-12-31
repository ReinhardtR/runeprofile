// @vitest-environment happy-dom
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { BrowserHost, Html } from "effect/ui/html";
import { vi } from "vitest";

import { ReloadForCode } from "./page.ts";

const Page = Html.component({
  name: "Page",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div.onMount(ReloadForCode()),
});

it.live("asks for missing code once there is a connection", () =>
  Effect.gen(function* () {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const asked = vi.fn();
    window.addEventListener("code-missing", asked);

    const container = document.createElement("div");
    document.body.append(container);
    yield* BrowserHost.mountEffect(Page, {}, container);
    yield* Effect.sleep("50 millis");
    expect(asked).not.toHaveBeenCalled();

    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    yield* Effect.sleep("50 millis");
    expect(asked).toHaveBeenCalledTimes(1);
  }),
);
