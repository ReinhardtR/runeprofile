import { Effect, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { type Html, HtmlMount } from "effect/ui/html";

import type { GroupMember } from "@runeprofile/contract/site/groups";

import { observeSize } from "../browser/observe.ts";
import { GameIcon } from "../components/game-icon.ts";
import { accountTypeIcon } from "../components/sprites.ts";
import { AppRoute } from "../routes.ts";
import { loadPlayer } from "../scene/load-models.ts";
import { SupporterName } from "../supporter/supporter-name.ts";

const drawGroup = Effect.fnUntraced(function* (
  canvas: HTMLCanvasElement,
  usernames: ReadonlyArray<string>,
) {
  const [models, { createGroupStage }] = yield* Effect.all(
    [
      Effect.forEach(usernames, loadPlayer, { concurrency: "unbounded" }),
      Effect.tryPromise(() => import("../scene/group-stage.ts")),
    ],
    { concurrency: "unbounded" },
  );
  const stage = yield* Effect.acquireRelease(
    Effect.try(() => createGroupStage(canvas, models)),
    (stage) => Effect.sync(() => stage.dispose()),
  );
  yield* observeSize(canvas, () =>
    stage.resize(canvas.clientWidth, canvas.clientHeight),
  );
  canvas.dataset.loaded = "";
  yield* HtmlMount.onScreen(canvas, {}).pipe(
    Stream.runForEach((isVisible) =>
      Effect.sync(() => (isVisible ? stage.play() : stage.pause())),
    ),
  );
});

export const DrawGroup = Mount.make(
  "DrawGroup",
  { args: { usernames: Schema.Array(Schema.String) } },
  (canvas: HTMLCanvasElement, { usernames }) =>
    drawGroup(canvas, usernames).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("Showing no group", cause),
      ),
      // The names are links, so they show without the group too.
      Effect.andThen(
        Effect.sync(() => {
          canvas.dataset.loaded = "";
        }),
      ),
      Effect.andThen(Effect.never),
    ),
);

/** All members next to each other. Their names come along with the models. */
export const GroupScene = <M>(
  h: Html.H<M>,
  members: ReadonlyArray<GroupMember>,
) =>
  h.div.class("relative size-full").children(
    h.canvas
      .class("peer absolute inset-0 size-full")
      .attr("aria-hidden", "true")
      .onMount(
        DrawGroup({ usernames: members.map(({ username }) => username) }),
      ),
    h.div
      .class(
        "absolute inset-x-0 top-4 z-20 hidden justify-center gap-x-6 peer-data-loaded:flex",
      )
      .children(
        members.map(({ username, accountType, perks }, index) => {
          // Brings the names closer to above the characters.
          const fromCenter = index - (members.length - 1) / 2;
          const shift = (fromCenter / members.length) * 40;
          return h.a
            .key(username)
            .attr("href", AppRoute.Profile.href({ params: { username } }))
            .class(
              "flex cursor-pointer items-center space-x-1.5 whitespace-nowrap rounded-md border border-border bg-background/80 px-3 py-1.5 font-runescape text-lg font-bold solid-text-shadow hover:underline",
            )
            .style({ transform: `translateX(${shift}%)` })
            .children(
              GameIcon(h, {
                src: accountTypeIcon(accountType.key),
                alt: accountType.name,
                size: 18,
                class: "drop-shadow-solid",
              }),
              SupporterName(h, { username, perks, class: "text-osrs-white" }),
            );
        }),
      ),
  );
