import { Array, Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { buttonClass } from "@runeprofile/ui/button";
import { labelClass } from "@runeprofile/ui/input";
import { Loading } from "@runeprofile/ui/nothing";
import { failed } from "@runeprofile/ui/toasts";

import { Section } from "../components/section.ts";
import { AppRoute } from "../routes.ts";
import { Download, type Scale, downloadIcons } from "./download-icons.ts";
import { IconCard } from "./icon-card.ts";
import { GetIcons, type Icon, type IconFile } from "./icons.ts";

const Message = UiSchema.TaggedEnum({
  ChangedFile: {},
  UpdatedSize: { percent: Schema.Int },
  Toggled: { name: Schema.String },
  Selected: { names: Schema.Array(Schema.String) },
  ClickedDownload: { download: Download },
  Downloaded: {},
  FailedDownload: {},
});

const DownloadIcons = Command.make(
  "DownloadIcons",
  { args: { download: Download } },
  ({ download }) =>
    downloadIcons(download).pipe(
      Effect.match({
        onSuccess: () => Message.Downloaded(),
        onFailure: () => Message.FailedDownload(),
      }),
    ),
);

const kilobytes = ({ icons }: IconFile) =>
  Math.ceil(
    icons.reduce((sum, { png }) => sum + (png.length * 3) / 4, 0) / 1024,
  );

export const IconsPage = Html.component({
  name: "IconsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Icons"]) }),
  model: Schema.Struct({
    percent: Schema.Int,
    selected: Schema.Array(Schema.String),
    isBusy: Schema.Boolean,
  }),
  message: Message,
  restore: (model) => ({ ...model, isBusy: false }),
  queries: { files: { query: GetIcons, args: () => ({}) } },
}).make({
  init: () => ({ percent: 100, selected: [], isBusy: false }),
  onPropsChange: ({ route }, previous) =>
    route.search.file === previous.route.search.file
      ? undefined
      : Message.ChangedFile(),
  update: {
    ChangedFile: ($) => $.evolve({ selected: [] }),
    UpdatedSize: ($, { percent }) => $.evolve({ percent }),
    Toggled: ($, { name }) =>
      $.evolve({
        selected: (selected) =>
          selected.includes(name)
            ? selected.filter((other) => other !== name)
            : [...selected, name],
      }),
    Selected: ($, { names }) => $.evolve({ selected: names }),
    ClickedDownload: ($, { download }) =>
      $.model.isBusy
        ? $.model
        : $.evolve({ isBusy: true }).run(DownloadIcons.make({ download })),
    Downloaded: ($) => $.evolve({ isBusy: false }),
    FailedDownload: ($) =>
      $.evolve({ isBusy: false }).send(
        ToastProvider,
        failed("Could not make the download"),
      ),
  },
  head: () => [Head.title("Icons")],
  view: (h, { isBusy, percent, selected }) => {
    const { files } = h.queries;
    if (!AsyncResult.isSuccess(files)) return Loading(h).key("loading");
    const { file: wanted } = h.props.route.search;
    const file =
      files.value.find(({ name }) => name === wanted) ??
      Array.getUnsafe(files.value, 0);
    const { icons } = file;
    const zip = (folder: string, icons: ReadonlyArray<Icon>, scale: Scale) =>
      Message.ClickedDownload({
        download: { folder, icons, scale, asZip: true },
      });
    const isAll = selected.length === icons.length;
    const downloads = [
      ["Download all", file.name, 1],
      ["2x", `${file.name}-2x`, 2],
      ["4x", `${file.name}-4x`, 4],
    ] as const;
    return h.div
      .key("icons")
      .class("grid grid-cols-1 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]")
      .children(
        h.nav
          .class("flex flex-col gap-0.5")
          .attr("aria-label", "Files")
          .children(
            files.value.map((other) =>
              h.a
                .key(other.name)
                .class(
                  "rounded-control px-3 py-1.5 hover:bg-muted aria-[current=page]:bg-picked",
                )
                .attrs({
                  href: AppRoute.Icons.href({ search: { file: other.name } }),
                  "aria-current": other === file ? "page" : undefined,
                })
                .children(
                  h.span
                    .class("block truncate font-semibold")
                    .children(other.name),
                  h.span
                    .class("block text-xs text-muted-foreground")
                    .children(
                      `${other.icons.length} icons, ${kilobytes(other)} KB`,
                    ),
                ),
            ),
          ),
        Section(h, {
          title: file.name,
          count: icons.length,
          hint: "As the site has them. Click icons to pick a few.",
          actions: downloads.map(([label, folder, scale]) =>
            h.button
              .key(label)
              .class(buttonClass())
              .attr("type", "button")
              .disabled(isBusy)
              .on("click", () => zip(folder, icons, scale))
              .children(label),
          ),
          children: [
            h.div
              .key("bar")
              .class("flex flex-wrap items-center gap-2")
              .children(
                h.button
                  .class(buttonClass({ variant: "ghost" }), "-ml-4")
                  .attr("type", "button")
                  .on(
                    "click",
                    Message.Selected({
                      names: isAll ? [] : icons.map(({ name }) => name),
                    }),
                  )
                  .children(isAll ? "Pick none" : "Pick all"),
                selected.length > 0 &&
                  h.button
                    .key("selected")
                    .class(buttonClass({ variant: "primary" }))
                    .attr("type", "button")
                    .disabled(isBusy)
                    .on("click", () =>
                      zip(
                        `${file.name}-selected`,
                        icons.filter(({ name }) => selected.includes(name)),
                        1,
                      ),
                    )
                    .children(`Download the ${selected.length} picked`),
                h.label.class("ml-auto flex items-center gap-2").children(
                  h.span.class(labelClass).children("Size"),
                  h.input
                    .class("accent-mark")
                    .attrs({
                      type: "range",
                      min: "25",
                      max: "200",
                      step: "25",
                    })
                    .value(`${percent}`)
                    .on("input", ({ value }) =>
                      Message.UpdatedSize({ percent: Number(value) }),
                    ),
                ),
              ),
            h.ul
              .key("icons")
              .class("flex flex-wrap gap-3")
              .children(
                icons.map((icon) =>
                  IconCard(h, {
                    icon,
                    size: Math.max(32, (64 * percent) / 100),
                    isSelected: selected.includes(icon.name),
                    onToggle: Message.Toggled({ name: icon.name }),
                    onDownload: (scale) =>
                      Message.ClickedDownload({
                        download: {
                          folder: file.name,
                          icons: [icon],
                          scale,
                          asZip: false,
                        },
                      }),
                  }),
                ),
              ),
          ],
        }),
      );
  },
});
