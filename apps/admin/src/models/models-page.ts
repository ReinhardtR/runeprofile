import { Effect, Schema } from "effect";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlFiles } from "effect/ui/html";
import { Form, ToastProvider } from "effect/ui/kit";

import { buttonClass } from "@runeprofile/ui/button";
import { CubeIcon } from "@runeprofile/ui/icons";
import { inputClass } from "@runeprofile/ui/input";
import { Nothing } from "@runeprofile/ui/nothing";
import { failed } from "@runeprofile/ui/toasts";

import { isPartOfId } from "../accounts/account.ts";
import { Section } from "../components/section.ts";
import { AppRoute } from "../routes.ts";
import { ModelView } from "./model-view.ts";
import { Shown } from "./show-model.ts";

const Chosen = Schema.instanceOf(File);

const Message = UiSchema.TaggedEnum({
  ChoseFile: { file: Chosen },
  ReadFile: { name: Schema.String, bytes: Schema.Uint8Array },
  FailedRead: { name: Schema.String },
  UpdatedName: { name: Schema.String },
  SubmittedName: {},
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

/** Or an id that someone pasted would be in the address. */
const canBeName = (text: string) => text !== "" && !isPartOfId(text);

/** Goes to the model of a name, or shows a file from this computer. */
export const ModelsPage = Html.component({
  name: "ModelsPage",
  model: Schema.Struct({
    name: Schema.String,
    file: Schema.NullOr(
      Schema.Struct({ name: Schema.String, bytes: Schema.Uint8Array }),
    ),
    opened: Schema.Int,
    spins: Schema.Boolean,
    shown: Schema.NullOr(Shown),
  }),
  message: Message,
}).make({
  init: () => ({ name: "", file: null, opened: 0, spins: false, shown: null }),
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
    UpdatedName: ($, { name }) => $.evolve({ name }),
    SubmittedName: ($) => {
      const username = $.model.name.trim();
      return canBeName(username)
        ? $.run(
            Router.push(
              AppRoute,
              AppRoute.Player({
                params: { username },
                search: { tab: "model" },
              }),
            ).pipe(Command.asNoop),
          )
        : $.model;
    },
    ToggledSpin: ($, { spins }) => $.evolve({ spins }),
    Showed: ($, { shown }) => $.evolve({ shown }),
  },
  head: () => [Head.title("Look at a model")],
  view: (h, { file, name, opened, shown, spins }) =>
    Section(h, {
      title: file?.name ?? "Look at a model",
      count: null,
      hint: "The one of any name, also without a profile. Or a ::rpmodel dump, or any other .glb or .ply: a file stays on this computer.",
      actions: [
        Form(h, {
          key: "name",
          onEmit: { Submitted: () => Message.SubmittedName() },
          view: (form) =>
            form.root(h.form.class("flex items-center gap-2")).children(
              h.input
                .class(inputClass, "w-48")
                .attrs({
                  "aria-label": "Name of a player",
                  placeholder: "Name of a player",
                  autocomplete: "off",
                })
                .value(name)
                .on("input", ({ value }) =>
                  Message.UpdatedName({ name: value }),
                ),
              h.button
                .class(buttonClass())
                .attr("type", "submit")
                .disabled(!canBeName(name.trim()))
                .children("Show their model"),
            ),
        }),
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
