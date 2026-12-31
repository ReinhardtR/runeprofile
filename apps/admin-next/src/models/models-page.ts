import { Effect, Schema } from "effect";
import { Command, Head, UiSchema } from "effect/ui";
import { Html, HtmlFiles } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { buttonClass } from "@runeprofile/ui/button";
import { CubeIcon } from "@runeprofile/ui/icons";
import { Nothing } from "@runeprofile/ui/nothing";
import { failed } from "@runeprofile/ui/toasts";

import { Section } from "../components/section.ts";
import { ModelView } from "./model-view.ts";
import { Shown } from "./show-model.ts";

const Chosen = Schema.instanceOf(File);

const Message = UiSchema.TaggedEnum({
  ChoseFile: { file: Chosen },
  ReadFile: { name: Schema.String, bytes: Schema.Uint8Array },
  FailedRead: { name: Schema.String },
  ToggledSpin: { spins: Schema.Boolean },
  Showed: { shown: Shown },
});

const ReadModel = Command.make(
  "ReadModel",
  { args: { file: Chosen }, mode: "switch" },
  ({ file }) =>
    HtmlFiles.readAsBytes(file).pipe(
      Effect.match({
        onSuccess: (bytes) => Message.ReadFile({ name: file.name, bytes }),
        onFailure: () => Message.FailedRead({ name: file.name }),
      }),
    ),
);

/** For a file from this computer. A player's model is on their own page. */
export const ModelsPage = Html.component({
  name: "ModelsPage",
  model: Schema.Struct({
    file: Schema.NullOr(
      Schema.Struct({ name: Schema.String, bytes: Schema.Uint8Array }),
    ),
    opened: Schema.Int,
    spins: Schema.Boolean,
    shown: Schema.NullOr(Shown),
  }),
  message: Message,
}).make({
  init: () => ({ file: null, opened: 0, spins: false, shown: null }),
  update: {
    ChoseFile: ($, { file }) => $.run(ReadModel.make({ file })),
    ReadFile: ($, { bytes, name }) =>
      $.evolve({
        file: { name, bytes },
        opened: (opened) => opened + 1,
        shown: null,
      }),
    FailedRead: ($, { name }) =>
      $.send(ToastProvider, failed(`Could not read ${name}`)),
    ToggledSpin: ($, { spins }) => $.evolve({ spins }),
    Showed: ($, { shown }) => $.evolve({ shown }),
  },
  head: () => [Head.title("Look at a model file")],
  view: (h, { file, opened, shown, spins }) =>
    Section(h, {
      title: file?.name ?? "Look at a model file",
      count: null,
      hint: "A ::rpmodel dump, or any other .glb or .ply. It stays on this computer. A player's own model is on their page.",
      actions: [
        h.label.class(buttonClass()).children(
          "Open a file",
          h.input
            .class("sr-only")
            .attrs({ type: "file", accept: ".glb,.ply" })
            .value("")
            .on("change", ({ files: [file] }) =>
              file === undefined ? undefined : Message.ChoseFile({ file }),
            ),
        ),
      ],
      children: [
        h.div
          .class("min-h-140")
          .dropTarget({ accepts: ["Files"] })
          .on("drop", ({ files: [file] }) =>
            file === undefined ? undefined : Message.ChoseFile({ file }),
          )
          .children(
            file === null
              ? h.div
                  .key("none")
                  .class(
                    "grid h-140 place-items-center rounded-box border border-dashed",
                  )
                  .children(Nothing(h, "Drop a file here", { icon: CubeIcon }))
              : ModelView(h, {
                  key: `${opened}`,
                  player: file.bytes,
                  pet: null,
                  spins,
                  shown,
                  controls: undefined,
                  onSpin: (isOn) => Message.ToggledSpin({ spins: isOn }),
                  onShown: (shown) => Message.Showed({ shown }),
                }).key("model"),
          ),
      ],
    }),
});
