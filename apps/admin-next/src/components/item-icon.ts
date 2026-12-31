import type { Html } from "effect/ui/html";

export const ItemIcon = <M>(h: Html.H<M>, itemId: number) =>
  h.img.class("size-6 shrink-0 object-contain").attrs({
    src: `https://cdn.runeprofile.com/item/${itemId}.png`,
    alt: "",
    loading: "lazy",
  });
