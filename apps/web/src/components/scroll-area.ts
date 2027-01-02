import { Effect } from "effect";
import { Mount, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** The second is for Safari before 18.2. */
export const noScrollbarClass =
  "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

const MIN_THUMB_HEIGHT = 24;
const BUTTON_STEP = 50;

const find = (area: HTMLElement, part: string) =>
  Effect.fromNullishOr(
    area.querySelector<HTMLElement>(`:scope [data-scroll="${part}"]`),
  ).pipe(Effect.orDie);

const DriveScrollbar = Mount.make(
  "DriveScrollbar",
  {},
  Effect.fnUntraced(function* (area: HTMLElement) {
    const content = yield* find(area, "content");
    const track = yield* find(area, "track");
    const thumb = yield* find(area, "thumb");
    const up = yield* find(area, "up");
    const down = yield* find(area, "down");

    const sync = () => {
      const { scrollTop, scrollHeight, clientHeight } = content;
      // No rubber-banding at the ends, as in game. Only while there is
      // something to scroll, so the page still scrolls over short lists.
      content.style.overscrollBehavior =
        scrollHeight > clientHeight + 1 ? "none" : "";
      const height = Math.max(
        (clientHeight / scrollHeight) * track.clientHeight,
        MIN_THUMB_HEIGHT,
      );
      const progress = scrollTop / Math.max(scrollHeight - clientHeight, 1);
      const top = progress * (track.clientHeight - height);
      thumb.style.height = `${Math.round(height)}px`;
      thumb.style.transform = `translateY(${Math.round(top)}px)`;
    };

    const scrollBy = (top: number) => content.scrollBy({ top });
    const drag = { y: 0, scrollTop: 0, active: false };
    const signal = yield* Effect.abortSignal;

    // The container has a fixed height, so content growing only ever resizes
    // its children. New ones are picked up when the content is swapped out.
    const resizes = new ResizeObserver(sync);
    const observe = () => {
      resizes.disconnect();
      resizes.observe(content);
      for (const child of content.children) resizes.observe(child);
    };
    const mutations = new MutationObserver(observe);

    yield* Effect.acquireRelease(
      Effect.sync(() => {
        observe();
        mutations.observe(content, { childList: true });
      }),
      () =>
        Effect.sync(() => {
          resizes.disconnect();
          mutations.disconnect();
        }),
    );

    content.addEventListener("scroll", sync, { passive: true, signal });
    up.addEventListener("click", () => scrollBy(-BUTTON_STEP), { signal });
    down.addEventListener("click", () => scrollBy(BUTTON_STEP), { signal });
    track.addEventListener(
      "pointerdown",
      (event) => {
        if (event.target !== track) return;
        const isAbove = event.clientY < thumb.getBoundingClientRect().top;
        scrollBy(isAbove ? -content.clientHeight : content.clientHeight);
      },
      { signal },
    );
    thumb.addEventListener(
      "pointerdown",
      (event) => {
        event.preventDefault();
        thumb.setPointerCapture(event.pointerId);
        Object.assign(drag, {
          y: event.clientY,
          scrollTop: content.scrollTop,
          active: true,
        });
      },
      { signal },
    );
    thumb.addEventListener(
      "pointermove",
      (event) => {
        if (!drag.active) return;
        // Rects, not client heights: pointer positions are in scaled pixels too.
        const ratio =
          (content.scrollHeight - content.clientHeight) /
          (track.getBoundingClientRect().height -
            thumb.getBoundingClientRect().height);
        content.scrollTop = drag.scrollTop + (event.clientY - drag.y) * ratio;
      },
      { signal },
    );
    const endDrag = () => {
      drag.active = false;
    };
    thumb.addEventListener("pointerup", endDrag, { signal });
    thumb.addEventListener("pointercancel", endDrag, { signal });

    return yield* Effect.never;
  }),
);

/** Lets the keyboard scroll something that has nothing to focus in it. */
export const reachable = (label: string) =>
  ({ role: "group", "aria-label": label, tabindex: "0" }) as const;

/**
 * A native scroll container with the in-game scrollbar drawn beside it. The
 * scrollbar is always there, so the layout stays the same whatever the content;
 * the thumb fills the track while everything fits.
 */
export const ScrollArea = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    /**
     * For content without links or buttons. In Safari only those take the
     * keyboard somewhere, so it stops at the area itself then.
     */
    readonly label?: string;
    readonly class?: string;
    readonly contentClass?: string;
    readonly children: C;
  },
) =>
  h.div
    .class("flex max-h-full grow overflow-hidden", options.class)
    .onMount(DriveScrollbar())
    .children(
      h.div
        .class(
          noScrollbarClass,
          "osrs-scroll-content min-w-0 flex-1 overflow-auto",
          options.contentClass,
        )
        .attr("data-scroll", "content")
        .attrs(options.label === undefined ? {} : reachable(options.label))
        .children(options.children),
      // Mouse affordances only: the content itself scrolls natively by wheel,
      // touch and keyboard, so none of this is announced or tabbable.
      h.div
        .class("flex flex-col")
        .attr("aria-hidden", "true")
        .children(
          h.button
            .class("osrs-scroll-up cursor-pointer")
            .attrs({ type: "button", tabindex: "-1", "data-scroll": "up" }),
          h.div
            .class("osrs-scroll-track relative grow")
            .attr("data-scroll", "track")
            .children(
              h.div
                .class(
                  "osrs-scroll-thumb absolute inset-x-0 top-0 h-full cursor-pointer",
                )
                .attr("data-scroll", "thumb"),
            ),
          h.button
            .class("osrs-scroll-down cursor-pointer")
            .attrs({ type: "button", tabindex: "-1", "data-scroll": "down" }),
        ),
    );
