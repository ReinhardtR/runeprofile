import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Group } from "@runeprofile/contract/site/groups";

import { Models } from "../api/models.ts";
import { inTurn } from "../browser/in-turn.ts";
import { GameIcon } from "../components/game-icon.ts";
import { LoadingNote, Skeleton } from "../components/skeleton.ts";
import { accountTypeIcon } from "../components/sprites.ts";
import { Footer } from "../layout/footer.ts";
import { sharedHead } from "../layout/head.ts";
import { Header } from "../layout/header.ts";
import { HomeLink } from "../layout/home-link.ts";
import { pageFailureFor } from "../layout/page-failure.ts";
import { markStatus } from "../layout/page-status.ts";
import { AppRoute, GroupRoute } from "../routes.ts";
import { GroupActivities } from "./group-activities.ts";
import { GroupLog } from "./group-log.ts";
import { GroupScene } from "./group-scene.ts";
import { GetGroup, isGroupName } from "./queries.ts";
import { mostCommon } from "./shared-log.ts";

const PAGE_ID = "group";

const GroupLogInTurn = inTurn(PAGE_ID, GroupLog);
const GroupActivitiesInTurn = inTurn(PAGE_ID, GroupActivities);

const Message = UiSchema.TaggedEnum({ PickedPage: { page: Schema.Finite } });

const GroupNotFound = <M>(h: Html.H<M>) =>
  markStatus(h, 404)
    .class("flex min-h-screen flex-col items-center justify-center gap-y-4")
    .children(
      h.p.class("text-2xl text-primary-foreground").children("Group not found"),
      h.p
        .class("text-center text-muted-foreground")
        .children(
          "This group does not exist or has no members.",
          h.br,
          "Make sure group members have updated their profiles using the plugin.",
          h.br,
          "If needed you can follow the guide ",
          h.a
            .attr("href", AppRoute.Guide.href())
            .class("text-secondary-foreground underline")
            .children("here"),
          ".",
        ),
      HomeLink(h),
    );

const Title = <M>(h: Html.H<M>, { name, members }: Group) => {
  const accountType = mostCommon(
    members.map(({ accountType }) => accountType),
    ({ key }) => key,
  );
  return h.div.class("flex flex-col items-start gap-y-2").children(
    h.div.class("flex items-center gap-x-2").children(
      accountType &&
        GameIcon(h, {
          src: accountTypeIcon(accountType.key),
          alt: accountType.name,
          size: 32,
          class: "drop-shadow-solid",
        }),
      h.h1.class("text-4xl font-bold text-secondary-foreground").children(name),
    ),
    h.p
      .class("text-sm text-muted-foreground")
      .children(
        `Group · ${members.length} ${members.length === 1 ? "member" : "members"}`,
      ),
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
    h.div
      .attr("id", parts.id)
      .class(
        "container relative mx-auto flex min-h-screen max-w-7xl flex-col px-4 py-8",
      )
      .children(
        parts.title,
        h.div.class("my-4 h-px w-full shrink-0 bg-border"),
        h.div
          .class("flex flex-col gap-y-8")
          .children(
            h.div
              .class(
                "h-[400px] w-full overflow-hidden rounded-lg border border-border bg-card",
              )
              .children(parts.scene),
            h.div
              .class("flex flex-col gap-x-8 gap-y-8 lg:flex-row")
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
      if (!isGroupName(params.name)) return GroupNotFound(h);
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
        .onErrorTag("AccountNotFound", () => GroupNotFound(h))
        .onFailure((_, failure) => GroupFailure(h, failure))
        .orElse(() =>
          Layout(h, {
            title: h.div.children(
              LoadingNote(h),
              Skeleton(h).class("h-10 w-64 max-w-full"),
              Skeleton(h).class("mt-2 h-5 w-36"),
            ),
            scene: Skeleton(h).class("size-full"),
            log: Skeleton(h).class("h-[480px]"),
            activities: Skeleton(h).class("h-[480px]"),
          }),
        );
    },
  })
  .pipe(Component.provide([Models.layer]));
