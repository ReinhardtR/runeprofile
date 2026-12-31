import { Effect, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { CLAN_IMAGES } from "@runeprofile/runescape/clan-page";

import { CloseIcon, ImagePlusIcon } from "../components/icons.ts";
import { PictureKind, fitPicture } from "./fit-picture.ts";

const TEXTS = {
  logo: { title: "Logo", hint: "Square, for example 256 × 256." },
  banner: {
    title: "Banner",
    hint: "Shows behind the player, with the top and bottom cut off on wide screens. Best at 1184 × 720 or larger.",
  },
};

const Message = UiSchema.TaggedEnum({
  Chose: { file: Schema.optional(Schema.instanceOf(File)) },
  Fitted: { url: Schema.String },
  FailedToFit: {},
  ClickedTakeOff: {},
});

export const PictureFieldEvents = UiSchema.TaggedEnum({
  /** With the URL of the new picture, or null to have none. */
  Changed: { url: Schema.NullOr(Schema.String) },
});

const FitPicture = Command.make(
  "FitPicture",
  {
    args: { kind: PictureKind, file: Schema.instanceOf(File) },
    mode: "switch",
  },
  ({ kind, file }) =>
    fitPicture(kind, file).pipe(
      Effect.match({
        onSuccess: (url) => Message.Fitted({ url }),
        onFailure: () => Message.FailedToFit(),
      }),
    ),
);

export const PictureField = Html.component({
  name: "PictureField",
  props: Schema.Struct({
    kind: PictureKind,
    url: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ hasFailed: Schema.Boolean }),
  message: Message,
  events: PictureFieldEvents,
}).make({
  init: () => ({ hasFailed: false }),
  update: {
    Chose: ($, { file }) =>
      file ? $.run(FitPicture.make({ kind: $.props.kind, file })) : $.model,
    Fitted: ($, { url }) =>
      $.set({ hasFailed: false }).emit(PictureFieldEvents.Changed({ url })),
    FailedToFit: () => ({ hasFailed: true }),
    ClickedTakeOff: ($) => $.emit(PictureFieldEvents.Changed({ url: null })),
  },
  view: (h, { hasFailed }) => {
    const { kind, url } = h.props;
    const { width, height } = CLAN_IMAGES[kind];
    const { title, hint } = TEXTS[kind];
    return h.section.children(
      h.h2.class("mb-2 font-semibold").children(title),
      h.div.class("flex items-center gap-x-3").children(
        h.label
          .class(
            "flex h-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-dashed border-muted-foreground/50 text-muted-foreground focus-within:border-primary hover:border-primary",
          )
          .style({ aspectRatio: `${width} / ${height}` })
          .children(
            url
              ? h.img
                  .attrs({ src: url, alt: "" })
                  .class("size-full object-cover")
              : ImagePlusIcon(h).class("size-5"),
            h.input
              .attrs({
                type: "file",
                accept: "image/png,image/jpeg,image/webp,image/gif",
                "aria-label": `Choose a ${title.toLowerCase()}`,
              })
              // So the same file can be chosen again after taking it off.
              .value("")
              .on("change", ({ files: [file] }) => Message.Chose({ file }))
              .class("sr-only"),
          ),
        h.div
          .class(
            "flex flex-col items-start gap-y-1 text-xs text-muted-foreground",
          )
          .children(
            hint,
            url &&
              h.button
                .attr("type", "button")
                .on("click", Message.ClickedTakeOff())
                .class(
                  "flex cursor-pointer items-center gap-x-1 hover:text-foreground",
                )
                .children(CloseIcon(h).class("size-3"), "Take off"),
          ),
      ),
      hasFailed &&
        h.p
          .attr("role", "alert")
          .class("mt-2 text-xs text-destructive")
          .children("This file isn't a picture we can use. Try a PNG or JPG."),
    );
  },
});
