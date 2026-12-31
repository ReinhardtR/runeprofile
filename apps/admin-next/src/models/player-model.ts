import { Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlFiles } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { Loading } from "@runeprofile/ui/nothing";
import { SwitchField } from "@runeprofile/ui/switch-field";

import { Loaded } from "../components/loaded.ts";
import { ModelView } from "./model-view.ts";
import { FindModel } from "./queries.ts";
import { Shown } from "./show-model.ts";

const Message = UiSchema.TaggedEnum({
  ToggledPet: { showsPet: Schema.Boolean },
  ToggledSpin: { spins: Schema.Boolean },
  Showed: { shown: Shown },
  ClickedDownload: { bytes: Schema.Uint8Array },
});

const DownloadModel = Command.make(
  "DownloadModel",
  { args: { name: Schema.String, bytes: Schema.Uint8Array } },
  ({ bytes, name }) =>
    HtmlFiles.download(new File([new Uint8Array(bytes)], name)).pipe(
      Effect.as(Component.noop),
    ),
);

/** What the plugin sent of someone, and of the pet that follows them. */
export const PlayerModel = Html.component({
  name: "PlayerModel",
  props: Schema.Struct({ username: Schema.String }),
  model: Schema.Struct({
    showsPet: Schema.Boolean,
    spins: Schema.Boolean,
    shown: Schema.NullOr(Shown),
  }),
  message: Message,
  queries: {
    player: {
      query: FindModel,
      args: ({ props }) => ({ payload: { ...props, kind: "player" as const } }),
    },
    pet: {
      query: FindModel,
      args: ({ props }) => ({ payload: { ...props, kind: "pet" as const } }),
    },
  },
}).make({
  init: () => ({ showsPet: true, spins: false, shown: null }),
  update: {
    ToggledPet: ($, { showsPet }) => $.evolve({ showsPet }),
    ToggledSpin: ($, { spins }) => $.evolve({ spins }),
    Showed: ($, { shown }) => $.evolve({ shown }),
    ClickedDownload: ($, { bytes }) => {
      const format = $.model.shown?.player?.format ?? "model";
      const name = `${$.props.username}.${format}`;
      return $.run(DownloadModel.make({ bytes, name }));
    },
  },
  view: (h, { shown, showsPet, spins }) => {
    const { pet, player } = h.queries;
    // Most players have no pet, so a failure there isn't worth a word.
    const hasPet = AsyncResult.isSuccess(pet);
    return AsyncResult.isInitial(pet)
      ? Loading(h, "Loading the model…").key("loading")
      : Loaded(h, player, (bytes) =>
          ModelView(h, {
            key: `${showsPet}`,
            player: bytes,
            pet: hasPet && showsPet ? pet.value : null,
            spins,
            shown,
            onSpin: (isOn) => Message.ToggledSpin({ spins: isOn }),
            onShown: (shown) => Message.Showed({ shown }),
            controls: [
              hasPet &&
                SwitchField(h, {
                  label: "Pet",
                  isOn: showsPet,
                  onToggle: (isOn) => Message.ToggledPet({ showsPet: isOn }),
                }).key("pet"),
              h.button
                .key("download")
                .class(buttonClass())
                .attr("type", "button")
                .on("click", () => Message.ClickedDownload({ bytes }))
                .children("Download"),
            ],
          }).key("model"),
        );
  },
});
