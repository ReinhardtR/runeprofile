import { Effect, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html, HtmlMount } from "effect/ui/html";

import { GroupMember } from "@runeprofile/contract/site/groups";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { accountTypeIcon } from "@runeprofile/ui/sprites";

import { loadCode } from "../browser/load-code.ts";
import { observeSize } from "../browser/observe.ts";
import { MissingPart } from "../browser/page.ts";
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
      loadCode(() => import("../scene/group-stage.ts")),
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

/** Ends when its code can't be loaded. */
export const DrawGroup = Mount.make(
  "DrawGroup",
  { args: { usernames: Schema.Array(Schema.String) } },
  (canvas: HTMLCanvasElement, { usernames }) =>
    drawGroup(canvas, usernames).pipe(
      Effect.catchTag("CodeMissing", (error) => Effect.succeed(error)),
      Effect.catchCause((cause) =>
        Effect.logWarning("Showing no group", cause),
      ),
      Effect.flatMap((missing) => {
        // The names are links, so they show without the group too.
        canvas.dataset.loaded = "";
        return missing ? Effect.void : Effect.never;
      }),
    ),
);

const Message = UiSchema.TaggedEnum({ MissedCode: {} });

/** All members next to each other, with their names. */
export const GroupScene = Html.component({
  name: "GroupScene",
  props: Schema.Struct({ members: Schema.Array(GroupMember) }),
  model: Schema.Struct({ isCodeMissing: Schema.Boolean }),
  message: Message,
}).make({
  init: () => ({ isCodeMissing: false }),
  update: { MissedCode: () => ({ isCodeMissing: true }) },
  view: (h, { isCodeMissing }) => {
    const { members } = h.props;
    const usernames = members.map(({ username }) => username);
    return h.div.class("relative flex flex-1 flex-col").children(
      h.div
        .class("peer relative min-h-56 flex-1 xl:absolute xl:inset-0")
        .children(
          isCodeMissing
            ? h.div
                .class("absolute inset-0")
                .attr("data-loaded", "")
                .children(MissingPart(h))
            : h.canvas
                .class("absolute inset-0 size-full")
                .attr("aria-hidden", "true")
                .onMount(
                  Mount.map(DrawGroup({ usernames }), () =>
                    Message.MissedCode(),
                  ),
                ),
        ),
      // Below the characters, or above them where there is the room.
      h.div
        .class(
          "flex flex-wrap justify-center gap-2 px-4 pb-4 xl:absolute xl:inset-x-0 xl:top-4 xl:z-20 xl:hidden xl:gap-x-6 xl:p-0 xl:peer-has-data-loaded:flex",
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
                "flex shrink-0 cursor-pointer items-center space-x-1.5 whitespace-nowrap rounded-control border border-border bg-background/80 px-3 py-1.5 font-runescape text-game font-bold solid-text-shadow hover:underline xl:translate-x-(--shift)",
              )
              .style({ "--shift": `${shift}%` })
              .children(
                GameIcon(h, {
                  src: accountTypeIcon(accountType.key),
                  alt: accountType.name,
                  size: 18,
                  class: "drop-shadow-game",
                }),
                SupporterName(h, { username, perks, class: "text-osrs-white" }),
              );
          }),
        ),
    );
  },
});
