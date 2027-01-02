import { Mount, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { SwitchField } from "@runeprofile/ui/switch-field";

import { ModelFactsList } from "./model-facts-list.ts";
import { ShowModel, type Shown } from "./show-model.ts";

/** Models as they are, with what they are made of or why they were refused. */
export const ModelView = <M, R = never>(
  h: Html.H<M>,
  options: {
    /** Another one for other models. */
    readonly key: string;
    readonly player: Uint8Array;
    readonly pet: Uint8Array | null;
    readonly spins: boolean;
    readonly shown: Shown | null;
    readonly controls: View.Input<M, R>;
    readonly onSpin: (spins: boolean) => M;
    readonly onShown: (shown: Shown) => M;
  },
) => {
  const { controls, key, onShown, pet, player, shown, spins } = options;
  const refused = shown?.refusals ?? [];
  const isEmpty = shown?.player === null;
  return h.div
    .class("grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]")
    .children(
      h.div.class("relative flex flex-col gap-3").children(
        refused.length > 0 &&
          h.div
            .key("refused")
            .class(
              "flex flex-col gap-3 text-center text-danger",
              isEmpty && "absolute inset-0 m-auto h-fit max-w-md",
            )
            .attr("role", "alert")
            .children(refused.map((refusal) => h.p(refusal))),
        h.canvas
          .key(key)
          .class("h-140 w-full touch-none rounded-box border bg-sunken")
          .attr("aria-label", "The model")
          .onMount(ShowModel({ player, pet, spins }).pipe(Mount.map(onShown))),
      ),
      h.div.class("flex flex-col gap-6").children(
        h.div.class("flex flex-col items-start gap-3").children(
          SwitchField(h, {
            label: "Spin",
            isOn: spins,
            onToggle: options.onSpin,
          }),
          controls,
        ),
        shown?.player && ModelFactsList(h, "Model", shown.player).key("player"),
        shown?.pet && ModelFactsList(h, "Pet", shown.pet).key("pet"),
      ),
    );
};
