import questionMarkImage from "#assets/misc/question-mark.png";
import { Effect } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { ApiUnavailable } from "../api/api.ts";
import type { ItemAtlas } from "../api/item-atlas.ts";
import { itemIconUrl } from "./external-links.ts";

const isBroken = (image: HTMLImageElement) =>
  image.complete && image.naturalWidth === 0;

const ReplaceBrokenImage = Mount.make(
  "ReplaceBrokenImage",
  {},
  Effect.fnUntraced(function* (image: HTMLImageElement) {
    const signal = yield* Effect.abortSignal;
    const replace = () => {
      image.src = questionMarkImage;
    };
    image.addEventListener("error", replace, { once: true, signal });
    if (isBroken(image)) replace();
    return yield* Effect.never;
  }),
);

const px = (value: number) => `${value}px`;

/**
 * Any item of the game. The collection log is drawn from one image with all of
 * its icons, and stays empty until that is there: loading icons one by one only
 * to swap them moments later is what the image is for.
 */
export const ItemIcon = <M>(
  h: Html.H<M>,
  options: {
    readonly atlas: AsyncResult.AsyncResult<ItemAtlas, ApiUnavailable>;
    readonly id: number;
    readonly name: string;
    readonly size: number;
    readonly class?: string;
  },
) => {
  const { atlas, id, name, size } = options;
  const box = { width: px(size), height: px(size) };
  if (AsyncResult.isInitial(atlas)) {
    return h.div.class(options.class).style(box);
  }

  const sheet = AsyncResult.isSuccess(atlas) ? atlas.value : undefined;
  const position = sheet?.icons[`${id}`];
  if (!sheet || !position) {
    return h.img
      .attrs({ src: itemIconUrl(id), alt: name })
      .class("object-contain", options.class)
      .style({ ...box, imageRendering: "pixelated" })
      .onMount(ReplaceBrokenImage());
  }

  const [x, y] = position;
  return (
    h.div
      .attrs({ role: "img", "aria-label": name })
      .class("flex items-center justify-center", options.class)
      .style(box)
      // Scaling the background instead would put its cells on fractions of a
      // pixel, and show the edge of the icons next to it.
      .children(
        h.div.style({
          width: px(sheet.cellWidth),
          height: px(sheet.cellHeight),
          flexShrink: "0",
          backgroundImage: `url(${sheet.atlas})`,
          backgroundPosition: `${-x}px ${-y}px`,
          imageRendering: "pixelated",
          transform: `scale(${size / sheet.cellWidth})`,
        }),
      )
  );
};
