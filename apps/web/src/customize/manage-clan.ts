import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import { ClanCustomization } from "@runeprofile/contract/site/customize";
import { ClanRole } from "@runeprofile/domain/clan";
import { linkClass } from "@runeprofile/ui/button";
import { KeepPlace } from "@runeprofile/ui/keep-place";
import { Note } from "@runeprofile/ui/note";
import { formatNumber, plural } from "@runeprofile/ui/numbers";
import { TabLinks } from "@runeprofile/ui/tabs";

import { GetMembersWithoutProfile } from "../clan/queries.ts";
import { BETA } from "../competition/beta-tag.ts";
import { GetOwnMembers } from "../competition/manage-api.ts";
import { OwnCompetitions } from "../competition/own-competitions.ts";
import { Logo } from "../layout/logo.ts";
import { AppRoute, ManageClanRoute } from "../routes.ts";
import { LogOut } from "./account.ts";
import { GetClanSyncs } from "./api.ts";
import { ClaimButton, hasClaimNews } from "./claim-button.ts";
import { ClanEditor } from "./clan-editor.ts";
import { ClanLists } from "./clan-lists.ts";
import { ClanStaff } from "./clan-staff.ts";
import { LoadingPreview } from "./customize-layout.ts";

/** What the owner of a clan and their staff can do, in tabs. */
export const ManageClan = Html.component({
  name: "ManageClan",
  props: Schema.Struct({
    route: ManageClanRoute,
    clanName: Schema.String,
    role: ClanRole,
    customization: ClanCustomization,
    problem: Schema.optional(Schema.String),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    syncs: {
      query: GetClanSyncs,
      args: ({ props }) => ({ username: props.customization.username }),
    },
    members: {
      query: GetOwnMembers,
      args: ({ props: { clanName } }) => ({ clanName }),
    },
    others: {
      query: GetMembersWithoutProfile,
      args: ({ props }) => ({ params: { name: props.clanName } }),
    },
  },
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { route, clanName, role, customization, problem } = h.props;
    const { username, management } = customization;
    const { syncs, members, others } = h.queries;
    // All at once, or the tabs would move when the number comes.
    const isLoading =
      AsyncResult.isInitial(syncs) ||
      AsyncResult.isInitial(members) ||
      AsyncResult.isInitial(others);
    if (isLoading) {
      return LoadingPreview(h);
    }
    const lists = Option.getOrUndefined(AsyncResult.value(syncs));
    const known = Option.getOrUndefined(AsyncResult.value(members));
    const unknown = Option.getOrUndefined(AsyncResult.value(others));
    const withProfile = known?.members.length ?? 0;
    const isOn = (tag: (typeof route)["_tag"]) => route._tag === tag;

    return h.div
      .class(
        "mx-auto flex min-h-svh w-full max-w-[62.5rem] flex-col px-4 pt-5 pb-16 has-[[data-save-bar]]:max-lg:pb-32 md:px-6",
      )
      .onMount(KeepPlace())
      .children(
        h.header
          .class("flex items-center justify-between gap-x-4")
          .children(
            Logo(h, { isShortOnPhones: true }),
            h.div
              .class("flex min-w-0 items-center gap-x-3")
              .children(
                h.span
                  .class("truncate text-muted-foreground")
                  .children(username),
                h.div.class("shrink-0 font-semibold").children(LogOut(h, {})),
              ),
          ),
        h.main.class("mt-7 flex min-w-0 flex-col").children(
          h.div
            .class("flex flex-wrap items-end justify-between gap-x-6 gap-y-1")
            .children(
              h.div
                .class("min-w-0")
                .children(
                  h.h1
                    .class("text-page text-mark [overflow-wrap:anywhere]")
                    .children(clanName),
                  h.p
                    .class("text-muted-foreground")
                    .children(
                      known && unknown && unknown.takenAt !== null
                        ? `${plural(withProfile + unknown.members.length, "member")} in the game, ${formatNumber(withProfile)} with a RuneProfile`
                        : known
                          ? `${plural(withProfile, "member")} with a RuneProfile`
                          : `Logged in as ${username}`,
                    ),
                ),
              h.a
                .attr(
                  "href",
                  AppRoute.Clan.href({ params: { name: clanName } }),
                )
                .class(linkClass, "font-semibold")
                .children("See the page"),
            ),
          (problem !== undefined ||
            (management !== null && hasClaimNews(management))) &&
            h.div
              .key("news")
              .class("mt-5 flex flex-col items-start gap-3 *:w-full")
              .children(
                problem !== undefined &&
                  Note(h, {
                    variant: "danger",
                    isAlert: true,
                    children: problem,
                  }),
                management !== null &&
                  hasClaimNews(management) &&
                  ClaimButton(h, { props: { username, clanName, management } }),
              ),
          h.div.class("mt-4 mb-6").children(
            TabLinks(h, {
              label: `Manage ${clanName}`,
              tabs: [
                {
                  label: "Members",
                  href: AppRoute.CustomizeClan.href(),
                  isOpen: isOn("CustomizeClan"),
                  todo: lists?.waiting ? "1" : undefined,
                },
                {
                  label: "Staff",
                  href: AppRoute.ManageStaff.href(),
                  isOpen: isOn("ManageStaff"),
                },
                {
                  label: "Competitions",
                  tag: BETA,
                  href: AppRoute.ManageCompetitions.href(),
                  isOpen: isOn("ManageCompetitions"),
                },
                {
                  label: "Page",
                  href: AppRoute.ManageClanPage.href(),
                  isOpen: isOn("ManageClanPage"),
                },
              ],
            }),
          ),
          // These stay, as they wait for an answer or hold what is filled in.
          ClanLists(h, {
            key: "members",
            props: { username, clanName, isOpen: isOn("CustomizeClan") },
          }),
          ClanStaff(h, {
            key: "staff",
            props: {
              username,
              clanName,
              role,
              staff: management?.staff ?? [],
              isOpen: isOn("ManageStaff"),
            },
          }),
          isOn("ManageCompetitions") &&
            OwnCompetitions(h, { key: "competitions" }),
          ClanEditor(h, {
            key: "page",
            props: { customization, tab: { isOpen: isOn("ManageClanPage") } },
          }),
        ),
      );
  },
});
