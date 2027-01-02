import { Cause, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Head } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { tryAgainFor } from "@runeprofile/ui/try-again";

import { TabStore } from "../browser/storage.ts";
import { GetMembersWithoutProfile } from "../clan/queries.ts";
import { CompetitionLayout } from "../competition/competition-layout.ts";
import { manageLayer } from "../competition/manage-api.ts";
import { NotStaff } from "../competition/not-staff.ts";
import { GetExampleClan } from "../home/queries.ts";
import { ManageClanRoute } from "../routes.ts";
import { playerModels } from "../scene/preload-player.ts";
import {
  CustomizeClient,
  GetClanCustomization,
  GetClanSyncs,
  messageOf,
} from "./api.ts";
import { ClaimClan, DecideOnSync, SetClanStaff } from "./change-clan.ts";
import { ClanEditor } from "./clan-editor.ts";
import { BrokenPreview, LoadingPreview } from "./customize-layout.ts";
import { ManageClan } from "./manage-clan.ts";
import { SaveClanPage } from "./save-clan-page.ts";
import { CustomizeSession, sessionLayer } from "./session.ts";

const TryAgain = tryAgainFor(GetClanCustomization);

const TITLES: Record<(typeof ManageClanRoute.Type)["_tag"], string> = {
  CustomizeClan: "Customize your clan page",
  ManageStaff: "Staff of your clan",
  ManageCompetitions: "Run clan competitions",
  ManageClanPage: "Customize your clan page",
};

/** Asks for the clan of who is logged in, if anyone is. */
const LoadClan = Html.component({
  name: "LoadClan",
  props: Schema.Struct({
    route: ManageClanRoute,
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
    const { route, username, problem } = h.props;
    const { clan } = h.queries;
    if (username === undefined) {
      const canTry =
        route._tag === "CustomizeClan" || route._tag === "ManageClanPage";
      return canTry
        ? h.div.children(ClanEditor(h, { props: { problem } }))
        : CompetitionLayout(h, [NotStaff(h, TITLES[route._tag])]);
    }
    const customization = Option.getOrUndefined(AsyncResult.value(clan));
    // What was there stays, with everything that is filled in.
    if (!customization && AsyncResult.isFailure(clan)) {
      return BrokenPreview(
        h,
        Option.match(Cause.findErrorOption(clan.cause), {
          onNone: () => "Something went wrong. Please try again.",
          onSome: messageOf,
        }),
        TryAgain(h, { props: { isAsking: clan.waiting } }),
      );
    }
    if (!customization) return h.div.children(LoadingPreview(h));
    const role = customization.management?.role;
    return h.div.children(
      customization.clan && role
        ? ManageClan(h, {
            props: {
              route,
              clanName: customization.clan.name,
              role,
              customization,
              problem,
            },
          })
        : ClanEditor(h, { props: { customization, problem } }),
    );
  },
});

/**
 * Runs the clan of who is logged in. Everyone else can try out what its page
 * can look like.
 */
export const CustomizeClanPage = Html.component({
  name: "CustomizeClanPage",
  props: Schema.Struct({ route: ManageClanRoute }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { session: CustomizeSession },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    head: ({ props }) => [
      Head.title(`${TITLES[props.route._tag]} | RuneProfile`),
      HtmlHead.meta({ name: "robots", content: "noindex, nofollow" }),
    ],
    view: (h) => {
      const { session } = h.reads.session;
      const username = session?.customization?.username;
      return h.div.children(
        session
          ? LoadClan(h, {
              key: username ?? "",
              props: {
                route: h.props.route,
                username,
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
      SaveClanPage.layer,
      ClaimClan.layer,
      SetClanStaff.layer,
      DecideOnSync.layer,
      GetClanCustomization.layer,
      GetClanSyncs.layer,
      GetMembersWithoutProfile.layer,
      GetExampleClan.layer,
      manageLayer,
      playerModels,
    ]),
    Component.provide([CustomizeClient.layer, TabStore.layer]),
  );
