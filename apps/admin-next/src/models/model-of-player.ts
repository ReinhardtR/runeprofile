import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Loading, Nothing } from "@runeprofile/ui/nothing";

/** With what draws in 3D, which few visits need. */
const PlayerModel = Component.lazy("PlayerModel", () =>
  import("./player-model.ts").then((module) => module.PlayerModel),
);

/** The name doesn't have to have a profile. */
export const ModelOfPlayer = <M>(h: Html.H<M>, username: string) =>
  PlayerModel(h, {
    key: "model",
    props: { username },
    fallback: (result) =>
      AsyncResult.isFailure(result)
        ? Nothing(h, "The viewer didn't load", { hint: "Reload the page." })
        : Loading(h),
  });
