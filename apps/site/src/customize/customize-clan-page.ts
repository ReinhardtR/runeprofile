import { Cause, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { TabStore } from "../browser/storage.ts";
import { tryAgainFor } from "../components/try-again.ts";
import { GetExampleClan } from "../home/queries.ts";
import { playerModels } from "../scene/preload-player.ts";
import { CustomizeClient, GetClanCustomization, messageOf } from "./api.ts";
import { ClanEditor } from "./clan-editor.ts";
import { Notice } from "./customize-layout.ts";
import { SaveClanPage } from "./save-clan-page.ts";
import { CustomizeSession, sessionLayer } from "./session.ts";

const TryAgain = tryAgainFor(GetClanCustomization);

/** Asks for the clan of who is logged in, if anyone is. */
const LoadClan = Html.component({
  name: "LoadClan",
  props: Schema.Struct({
    username: Schema.optional(Schema.String),
    problem: Schema.optional(Schema.String),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    clan: {
      query: GetClanCustomization,
      args: ({ props: { username } }) =>
        username === undefined ? undefined : { username },
    },
  },
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { username, problem } = h.props;
    const { clan } = h.queries;
    const customization = Option.getOrUndefined(AsyncResult.value(clan));
    if (AsyncResult.isFailure(clan)) {
      return Notice(
        h,
        Option.match(Cause.findErrorOption(clan.cause), {
          onNone: () => "Something went wrong. Please try again.",
          onSome: messageOf,
        }),
        TryAgain(h, { props: { isAsking: clan.waiting } }),
      );
    }
    return h.div.children(
      username === undefined || customization
        ? ClanEditor(h, { props: { customization, problem } })
        : Notice(h, "Loading"),
    );
  },
});

/** Try a logo, banner and links on a clan's page, and save them as its owner. */
export const CustomizeClanPage = Html.component({
  name: "CustomizeClanPage",
  model: Schema.Null,
  message: Schema.Never,
  reads: { session: CustomizeSession },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    head: () => [
      Head.title("Customize your clan page | RuneProfile"),
      HtmlHead.meta({ name: "robots", content: "noindex, nofollow" }),
    ],
    view: (h) => {
      const { session } = h.reads.session;
      const username = session?.customization?.username;
      return h.div.children(
        session
          ? LoadClan(h, {
              key: username ?? "",
              props: { username, problem: session.problem },
            })
          : Notice(h, "Loading"),
      );
    },
  })
  .pipe(
    Component.provide([
      CustomizeSession,
      sessionLayer,
      SaveClanPage.layer,
      GetClanCustomization.layer,
      GetExampleClan.layer,
      playerModels,
    ]),
    Component.provide([CustomizeClient.layer, TabStore.layer]),
  );
