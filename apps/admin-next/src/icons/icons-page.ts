import { Array, Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { failed } from "../components/toasts.ts";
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
    if (!AsyncResult.isSuccess(files)) {
      return h.p.class("hint").children("Loading…");
    }
    const { file: wanted } = h.props.route.search;
    const file =
      files.value.find(({ name }) => name === wanted) ??
      Array.getUnsafe(files.value, 0);
    const { icons } = file;
    const zip = (folder: string, icons: ReadonlyArray<Icon>, scale: Scale) =>
      Message.ClickedDownload({
        download: { folder, icons, scale, asZip: true },
      });
    return h.section.class("stack").children(
      h.h1.class("title").children("Icons"),
      h.nav.class("grid grid-cols-4 gap-2").children(
        files.value.map((other) =>
          h.a
            .key(other.name)
            .class("sidebar-link card")
            .attrs({
              href: AppRoute.Icons.href({ search: { file: other.name } }),
              "aria-current": other === file ? "page" : undefined,
            })
            .children(
              other.name,
              h.span
                .class("hint block text-xs")
                .children(
                  `${other.icons.length} icons, ${kilobytes(other)} KB`,
                ),
            ),
        ),
      ),
      h.div.class("row").children(
        h.button
          .class("button")
          .on(
            "click",
            Message.Selected({
              names:
                selected.length === icons.length
                  ? []
                  : icons.map(({ name }) => name),
            }),
          )
          .children(
            selected.length === icons.length ? "Select none" : "Select all",
          ),
        h.button
          .class("button")
          .disabled(isBusy || selected.length === 0)
          .on("click", () =>
            zip(
              `${file.name}-selected`,
              icons.filter(({ name }) => selected.includes(name)),
              1,
            ),
          )
          .children(`Download selected (${selected.length})`),
        h.button
          .class("button")
          .disabled(isBusy)
          .on("click", () => zip(file.name, icons, 1))
          .children("Download all"),
        h.button
          .class("button")
          .disabled(isBusy)
          .on("click", () => zip(`${file.name}-2x`, icons, 2))
          .children("All at 2x"),
        h.button
          .class("button")
          .disabled(isBusy)
          .on("click", () => zip(`${file.name}-4x`, icons, 4))
          .children("All at 4x"),
        h.label.class("row ml-auto").children(
          "Size",
          h.input
            .attrs({ type: "range", min: "25", max: "200", step: "25" })
            .value(`${percent}`)
            .on("input", ({ value }) =>
              Message.UpdatedSize({ percent: Number(value) }),
            ),
          h.span.class("hint w-10").children(`${percent}%`),
        ),
      ),
      h.ul.class("flex flex-wrap gap-3").children(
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
    );
  },
});
