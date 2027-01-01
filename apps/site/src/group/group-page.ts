import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Group } from "@runeprofile/contract/site/groups";
import { linkClass } from "@runeprofile/ui/button";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { plural } from "@runeprofile/ui/numbers";
import { LoadingNote, Skeleton } from "@runeprofile/ui/skeleton";
import { accountTypeIcon } from "@runeprofile/ui/sprites";

import { Models } from "../api/models.ts";
import { inTurn } from "../browser/in-turn.ts";
import { containerClass } from "../layout/container.ts";
import { Footer } from "../layout/footer.ts";
import { sharedHead } from "../layout/head.ts";
import { Header } from "../layout/header.ts";
import { Hint, NotFound } from "../layout/not-found.ts";
import { pageFailureFor } from "../layout/page-failure.ts";
import { AppRoute, GroupRoute } from "../routes.ts";
import { GroupActivities } from "./group-activities.ts";
import { GroupLog } from "./group-log.ts";
import { GroupScene } from "./group-scene.ts";
import { GetGroup, GetGroupActivities, isGroupName } from "./queries.ts";
import { mostCommon } from "./shared-log.ts";

const PAGE_ID = "group";

const GroupLogInTurn = inTurn(PAGE_ID, GroupLog);
const GroupActivitiesInTurn = inTurn(PAGE_ID, GroupActivities);

const Message = UiSchema.TaggedEnum({ PickedPage: { page: Schema.Finite } });

const GroupNotFound = <M>(h: Html.H<M>, name: string) =>
  NotFound(h, {
    kind: "group",
    name,
    search: { label: "Find a group", action: AppRoute.SearchGroups.href() },
    hints: Hint(h).children(
      h.p.children(
        "Make sure group members have updated their profiles using the plugin. If needed you can follow ",
        h.a
          .attr("href", AppRoute.Guide.href())
          .class(linkClass)
          .children("the guide"),
        ".",
      ),
    ),
  });

const Title = <M>(h: Html.H<M>, { name, members }: Group) => {
  const accountType = mostCommon(
    members.map(({ accountType }) => accountType),
    ({ key }) => key,
  );
  return h.div.class("mb-5 flex flex-col items-start gap-y-1").children(
    h.div.class("flex items-center gap-x-2").children(
      accountType &&
        GameIcon(h, {
          src: accountTypeIcon(accountType.key),
          alt: accountType.name,
          size: 28,
          class: "shrink-0 drop-shadow-game",
        }),
      h.h1
        .class("min-w-0 text-page text-mark [overflow-wrap:anywhere]")
        .children(name),
    ),
    h.p
      .class("text-muted-foreground")
      .children(`Group · ${plural(members.length, "member")}`),
  );
};

type Part<R> = View.Input<typeof Message.Type, R>;

const Layout = <Scene, Log, Activities>(
  h: Html.H<typeof Message.Type>,
  parts: {
    /** Only of a group that is there: its parts arrive in turn. */
    readonly id?: string;
    readonly title: Part<never>;
    readonly scene: Part<Scene>;
    readonly log: Part<Log>;
    readonly activities: Part<Activities>;
  },
) =>
  h.div.children(
    Header(h, {}),
    h.main
      .attr("id", parts.id)
      .class(containerClass, "flex min-h-svh flex-col pt-6 pb-16")
      .children(
        parts.title,
        h.div
          .class("flex flex-col gap-y-8")
          .children(
            h.div
              .class(
                "flex min-h-100 flex-col overflow-hidden rounded-box border bg-card xl:h-100",
              )
              .children(parts.scene),
            h.div
              .class("flex flex-col gap-8 lg:flex-row")
              .children(
                h.div.class("w-full lg:max-w-[680px]").children(parts.log),
                h.div
                  .class("flex-1 lg:min-w-[400px]")
                  .children(parts.activities),
              ),
          ),
      ),
    Footer(h),
  );

const GroupFailure = pageFailureFor(GetGroup);

export const GroupPage = Html.component({
  name: "GroupPage",
  props: Schema.Struct({ route: GroupRoute }),
  model: Schema.Null,
  message: Message,
  queries: {
    group: {
      query: GetGroup,
      args: ({ props: { route } }) =>
        isGroupName(route.params.name) ? { params: route.params } : undefined,
    },
    // `GroupActivities` shows these, but only asks once the group is there.
    activities: {
      query: GetGroupActivities,
      args: ({
        props: {
          route: { params, search },
        },
      }) =>
        isGroupName(params.name)
          ? { params, query: { page: search.activityPage ?? 1 } }
          : undefined,
      restore: false,
    },
  },
})
  .make({
    init: () => null,
    update: ($, { page }) =>
      $.run(
        Router.patchSearch(
          AppRoute,
          $.props.route,
          { activityPage: page },
          { history: "push", scroll: false },
        ).pipe(Command.asNoop),
      ),
    head: ({ props, queries }) => {
      const name = AsyncResult.isSuccess(queries.group)
        ? queries.group.value.name
        : props.route.params.name;
      return sharedHead({
        title: `${name} (Group) | RuneProfile`,
        description: `View the ${name} group's Old School RuneScape progress and achievements on RuneProfile.`,
        path: AppRoute.Group.href({ params: { name } }),
      });
    },
    view: (h) => {
      const { params, search } = h.props.route;
      if (!isGroupName(params.name)) return GroupNotFound(h, params.name);
      return AsyncResult.builder(h.queries.group)
        .onSuccess((group) =>
          Layout(h, {
            id: PAGE_ID,
            title: Title(h, group),
            scene: GroupScene(h, { props: { members: group.members } }),
            log: GroupLogInTurn(h, {
              props: { members: group.members, pageName: search.page },
            }),
            activities: GroupActivitiesInTurn(h, {
              props: { name: params.name, page: search.activityPage ?? 1 },
              onEmit: ({ page }) => Message.PickedPage({ page }),
            }),
          }),
        )
        .onErrorTag("AccountNotFound", () => GroupNotFound(h, params.name))
        .onFailure((_, failure) => GroupFailure(h, failure))
        .orElse(() =>
          Layout(h, {
            title: h.div
              .class("mb-5")
              .children(
                LoadingNote(h),
                Skeleton(h).class("h-8 w-64 max-w-full"),
                Skeleton(h).class("mt-1 h-5 w-36"),
              ),
            scene: Skeleton(h).class("flex-1"),
            log: Skeleton(h).class("h-120"),
            activities: Skeleton(h).class("h-120"),
          }),
        );
    },
  })
  .pipe(Component.provide([Models.layer]));
