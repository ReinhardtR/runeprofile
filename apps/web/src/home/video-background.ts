import { Effect, Schema, Stream } from "effect";
import { Mount, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const Message = UiSchema.TaggedEnum({ Started: {}, Played: {}, GaveUp: {} });

/** How long it stays black before the still picture takes over. */
const PATIENCE = "5 seconds";

/**
 * A browser keeps downloading for a video that is gone, and the next one with
 * the same file waits for that, up to half a minute.
 */
const stopDownload = (video: HTMLVideoElement) =>
  Effect.sync(() => {
    video.replaceChildren();
    video.load();
  });

/** Fails where it may not play by itself, as on an iPhone saving power. */
const PlayVideo = Mount.make(
  "PlayVideo",
  {},
  Effect.fnUntraced(function* (video: HTMLVideoElement) {
    yield* Effect.addFinalizer(() => stopDownload(video));
    video.muted = true;
    return yield* Effect.tryPromise(() => video.play()).pipe(
      Effect.as(Message.Played()),
      Effect.orElseSucceed(() => Message.GaveUp()),
    );
  }),
);

const COVER = "absolute inset-0 size-full object-cover";

/**
 * A silent video that fills its container and loops, also for visitors who ask
 * for less motion: it is all there is to see. Browsers take the first of the
 * sources that they can play.
 */
export const VideoBackground = Html.component({
  name: "VideoBackground",
  props: Schema.Struct({
    sources: Schema.Array(
      Schema.Struct({ src: Schema.String, type: Schema.String }),
    ),
    poster: Schema.String,
  }),
  model: Schema.Struct({
    isStarted: Schema.Boolean,
    isPlaying: Schema.Boolean,
    hasGivenUp: Schema.Boolean,
  }),
  message: Message,
  restore: false,
}).make({
  init: () => ({ isStarted: false, isPlaying: false, hasGivenUp: false }),
  update: {
    Started: ($) => $.evolve({ isStarted: true }),
    Played: ($) => $.evolve({ isPlaying: true }),
    GaveUp: ($) => $.evolve({ hasGivenUp: true }),
  },
  subscriptions: () => [
    Subscription.make(
      "start",
      Stream.make(Message.Started()).pipe(
        Stream.concat(
          Stream.fromEffect(
            Effect.as(Effect.sleep(PATIENCE), Message.GaveUp()),
          ),
        ),
      ),
    ),
  ],
  view: (h, { isStarted, isPlaying, hasGivenUp }) => {
    const { sources, poster } = h.props;
    const visible = "opacity-100 transition-opacity duration-1000";
    const hidden = "opacity-0 transition-opacity duration-1000";
    return h.div
      .class("absolute inset-0 overflow-hidden bg-background")
      .children(
        h.img
          .attrs({ src: poster, alt: "" })
          .class(COVER, hasGivenUp && !isPlaying ? visible : hidden),
        isStarted &&
          h.video
            .attrs({
              loop: "",
              playsinline: "",
              preload: "auto",
              disablepictureinpicture: "",
              "aria-hidden": "true",
            })
            .class(COVER, "pointer-events-none", isPlaying ? visible : hidden)
            .onMount(PlayVideo())
            .children(
              sources.map(({ src, type }) =>
                h.source.key(src).attrs({ src, type }),
              ),
            ),
      );
  },
});
