import React from "react";

import { cn } from "~/shared/utils";

const MIN_THUMB_HEIGHT = 24;
const BUTTON_STEP = 50;

type ScrollAreaProps = {
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
};

/**
 * A native scroll container with the in-game scrollbar drawn beside it. The
 * scrollbar is hidden while everything fits.
 */
export function ScrollArea({
  children,
  className,
  contentClassName,
  scrollRef,
}: ScrollAreaProps) {
  const internalRef = React.useRef<HTMLDivElement>(null);
  const contentRef = scrollRef ?? internalRef;
  const trackRef = React.useRef<HTMLDivElement>(null);
  const thumbRef = React.useRef<HTMLDivElement>(null);
  const dragRef = React.useRef<{ y: number; scrollTop: number } | null>(null);

  const [isOverflowing, setIsOverflowing] = React.useState(false);

  // Written straight to the thumb's style: this runs on every scroll event, and
  // rendering the (often long) list again for each one would be wasteful.
  const syncThumb = React.useCallback(() => {
    const content = contentRef.current;
    if (!content) return;

    const { scrollTop, scrollHeight, clientHeight } = content;
    setIsOverflowing(scrollHeight > clientHeight + 1);

    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!track || !thumb || scrollHeight <= clientHeight) return;

    const height = Math.max(
      (clientHeight / scrollHeight) * track.clientHeight,
      MIN_THUMB_HEIGHT,
    );
    const progress = scrollTop / (scrollHeight - clientHeight);
    thumb.style.height = `${Math.round(height)}px`;
    thumb.style.transform = `translateY(${Math.round(
      progress * (track.clientHeight - height),
    )}px)`;
  }, [contentRef]);

  React.useEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    // The container has a fixed height, so content growing (a virtualized list
    // after a filter change, say) only ever resizes its children. Watch those
    // too, and pick up new ones when the content is swapped out.
    const resizeObserver = new ResizeObserver(syncThumb);
    const observe = () => {
      resizeObserver.disconnect();
      resizeObserver.observe(content);
      for (const child of content.children) resizeObserver.observe(child);
    };
    const mutationObserver = new MutationObserver(observe);

    observe();
    mutationObserver.observe(content, { childList: true });
    content.addEventListener("scroll", syncThumb, { passive: true });

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      content.removeEventListener("scroll", syncThumb);
    };
  }, [contentRef, syncThumb]);

  // The track only has a size once the scrollbar is showing.
  React.useLayoutEffect(syncThumb, [isOverflowing, syncThumb]);

  const scrollBy = (top: number) => contentRef.current?.scrollBy({ top });

  const handleTrackPointerDown = (event: React.PointerEvent) => {
    const content = contentRef.current;
    const thumb = thumbRef.current;
    if (!content || !thumb || event.target !== event.currentTarget) return;
    const isAboveThumb = event.clientY < thumb.getBoundingClientRect().top;
    scrollBy(isAboveThumb ? -content.clientHeight : content.clientHeight);
  };

  const handleThumbPointerDown = (event: React.PointerEvent) => {
    if (!contentRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      y: event.clientY,
      scrollTop: contentRef.current.scrollTop,
    };
  };

  const handleThumbPointerMove = (event: React.PointerEvent) => {
    const content = contentRef.current;
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!dragRef.current || !content || !track || !thumb) return;
    // Rects, not client heights: pointer positions are in scaled pixels too.
    const ratio =
      (content.scrollHeight - content.clientHeight) /
      (track.getBoundingClientRect().height -
        thumb.getBoundingClientRect().height);
    content.scrollTop =
      dragRef.current.scrollTop + (event.clientY - dragRef.current.y) * ratio;
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  return (
    <div className={cn("flex max-h-full grow overflow-hidden", className)}>
      <div
        ref={contentRef}
        className={cn(
          "min-w-0 flex-1 overflow-auto scrollbar-hide",
          // No rubber-banding at the ends, as in game. Only while there is
          // something to scroll, so the page still scrolls over short lists.
          isOverflowing && "overscroll-none",
          contentClassName,
        )}
      >
        {children}
      </div>

      {/* Mouse affordances only: the content itself scrolls natively by wheel,
          touch and keyboard, so none of this is announced or tabbable. */}
      <div
        className={cn("flex flex-col", !isOverflowing && "hidden")}
        aria-hidden="true"
      >
        <button
          type="button"
          tabIndex={-1}
          className="osrs-scroll-up cursor-pointer"
          onClick={() => scrollBy(-BUTTON_STEP)}
        />
        <div
          ref={trackRef}
          className="osrs-scroll-track relative grow"
          onPointerDown={handleTrackPointerDown}
        >
          <div
            ref={thumbRef}
            className="osrs-scroll-thumb absolute inset-x-0 top-0 cursor-pointer"
            onPointerDown={handleThumbPointerDown}
            onPointerMove={handleThumbPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
        </div>
        <button
          type="button"
          tabIndex={-1}
          className="osrs-scroll-down cursor-pointer"
          onClick={() => scrollBy(BUTTON_STEP)}
        />
      </div>
    </div>
  );
}
