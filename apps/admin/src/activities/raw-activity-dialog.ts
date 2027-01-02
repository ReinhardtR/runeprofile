import type { Html } from "effect/ui/html";

import { CopyButton } from "@runeprofile/ui/copy-button";
import { Facts } from "@runeprofile/ui/facts";
import { Modal } from "@runeprofile/ui/modal";

import type { SavedActivity } from "./activities-api.ts";

/** As it is in the database. */
export const RawActivityDialog = <M>(
  h: Html.H<M>,
  options: { readonly activity: SavedActivity; readonly onClose: () => M },
) => {
  const { createdAt, data, id, type } = options.activity;
  return Modal(h, {
    title: "Raw data",
    onClose: options.onClose,
    children: [
      Facts(h, [
        [
          "ID",
          h.span
            .class("flex items-center gap-1")
            .children(
              h.code.class("truncate").children(id),
              CopyButton(h, { props: { label: "Copy the ID", value: id } }),
            ),
        ],
        ["Type", h.code(type)],
        ["When (UTC)", createdAt],
      ]),
      h.pre
        .class("overflow-x-auto rounded-control bg-muted p-3")
        .children(JSON.stringify(data, null, 2)),
    ],
  });
};
