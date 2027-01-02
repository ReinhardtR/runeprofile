import { Schema } from "effect";
import { Component, Head } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { Models } from "../api/models.ts";
import { TabStore } from "../browser/storage.ts";
import { GetHiscores, ListActivities } from "../profile/queries.ts";
import { CustomizeClient } from "./api.ts";
import { LoadingPreview } from "./customize-layout.ts";
import { LookEditor } from "./look-editor.ts";
import { CustomizeSession, sessionLayer } from "./session.ts";

/** Try every look on a real profile, and save one if you're a supporter. */
export const CustomizePage = Html.component({
  name: "CustomizePage",
  model: Schema.Null,
  message: Schema.Never,
  reads: { session: CustomizeSession },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    head: () => [
      Head.title("Customize your profile | RuneProfile"),
      HtmlHead.meta({ name: "robots", content: "noindex, nofollow" }),
    ],
    view: (h) => {
      const { session } = h.reads.session;
      return h.div.children(
        session
          ? LookEditor(h, {
              // Starts over with the saved look when someone logs in or out.
              key: session.customization?.username ?? "",
              props: {
                customization: session.customization,
                problem: session.problem,
              },
            })
          : LoadingPreview(h),
      );
    },
  })
  .pipe(
    Component.provide([
      CustomizeSession,
      sessionLayer,
      GetHiscores.layer,
      ListActivities.layer,
      Models.layer,
    ]),
    Component.provide([CustomizeClient.layer, TabStore.layer]),
  );
