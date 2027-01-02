import { Schema, Struct } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Clan } from "@runeprofile/contract/site/clans";
import { ClanLinks, ClanMoment } from "@runeprofile/domain/clan";
import { LoaderIcon } from "@runeprofile/ui/icons";
import { plural } from "@runeprofile/ui/numbers";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { type TipParts, Tips } from "@runeprofile/ui/tips";

import { PhraseText } from "../activities/phrases.ts";
import { type ItemAtlasResult, itemAtlasQuery } from "../api/item-atlas.ts";
import { itemIconUrl } from "../components/external-links.ts";
import { ClockIcon } from "../components/icons.ts";
import { ItemIcon } from "../components/item-icon.ts";
import { PlayerScene, PlayerSceneLoader } from "../scene/player-scene.ts";
import { PreloadPlayer } from "../scene/preload-player.ts";
import { savedFlag } from "../settings/flags.ts";
import { type Branding, BrandingLinks } from "./branding.ts";
import {
  type Highlight,
  type HighlightItem,
  leaderHighlight,
  momentHighlight,
} from "./highlights.ts";
import { MemberName } from "./member-name.ts";

const HEIGHT = "h-[440px] @4xl:h-[420px]";
const PLACEHOLDERS = [1, 2, 3, 4, 5];

/** The clan's banner, or a soft light behind the player without one. */
const Background = <M>(h: Html.H<M>, bannerUrl: string | undefined) =>
  bannerUrl
    ? h.div.class("absolute inset-0").children(
        h.img
          .attrs({ src: bannerUrl, alt: "" })
          .class("size-full object-cover"),
        // Keeps the text readable on any picture: along the left, and more so
        // in the corner with the smallest letters.
        h.div.class(
          "absolute inset-0 bg-[linear-gradient(to_right,--alpha(var(--color-background)/75%),--alpha(var(--color-background)/15%)_50%,--alpha(var(--color-background)/25%))]",
        ),
        h.div.class(
          HEIGHT,
          "absolute inset-x-0 top-0 bg-[radial-gradient(ellipse_420px_260px_at_bottom_left,--alpha(var(--color-background)/85%),--alpha(var(--color-background)/60%)_45%,transparent)]",
        ),
      )
    : h.div.class(
        HEIGHT,
        "absolute inset-x-0 top-0 bg-[radial-gradient(ellipse_at_50%_60%,var(--color-muted),transparent_60%)]",
      );

const PixelIcon = <M>(h: Html.H<M>, itemId: number) =>
  h.img
    // A new element each time, so the last picture doesn't linger.
    .key(`${itemId}`)
    .attrs({ src: itemIconUrl(itemId), alt: "" })
    .class(
      "shrink-0 object-contain drop-shadow-solid [image-rendering:pixelated]",
    );

const MAX_TIP_ITEMS = 24;

/** Names everything in a highlight that is about more than one item. */
const ItemsTip = <M>(
  h: Html.H<M>,
  tips: TipParts,
  options: {
    readonly items: ReadonlyArray<HighlightItem> | undefined;
    readonly atlas: ItemAtlasResult;
  },
) => {
  const { items, atlas } = options;
  return tips.positioner(h.div).children(
    items &&
      tips
        .popup(h.div)
        .class(
          "max-w-[calc(100vw-16px)] font-runescape text-game-sm leading-none solid-text-shadow",
        )
        .children(
          h.ul
            .class(
              "grid gap-x-5 gap-y-1",
              items.length > MAX_TIP_ITEMS / 3 && "grid-cols-2",
            )
            .children(
              items.slice(0, MAX_TIP_ITEMS).map(({ id, name, value }) =>
                h.li.class("flex min-w-0 items-center gap-x-2").children(
                  ItemIcon(h, {
                    atlas,
                    id,
                    name: "",
                    size: 24,
                    class: "shrink-0",
                  }),
                  h.span.class("truncate text-osrs-white").children(name),
                  value &&
                    h.span
                      .class("ml-auto pl-3 text-osrs-yellow")
                      .children(value),
                ),
              ),
            ),
          items.length > MAX_TIP_ITEMS &&
            h.p
              .class("mt-2 text-osrs-light-gray")
              .children(`and ${items.length - MAX_TIP_ITEMS} more`),
        ),
  );
};

const MAX_STORY_ICONS = 7;

const StoryItems = <M>(
  h: Html.H<M>,
  options: {
    readonly items: ReadonlyArray<HighlightItem>;
    readonly atlas: ItemAtlasResult;
  },
) => {
  const { items, atlas } = options;
  return Tips(h, {
    key: "story",
    // For a touchscreen, which can't hover.
    props: { closeOnClick: false },
    view: (tips) =>
      h.div.children(
        tips
          .trigger(h.button.id(h.id("story")))
          .attrs({ type: "button", "aria-label": "Show the items" })
          .class(
            "mt-2 flex cursor-pointer flex-wrap items-center gap-1.5 text-left",
          )
          .children(
            items.slice(0, MAX_STORY_ICONS).map(({ id }) =>
              h.span.children(
                ItemIcon(h, {
                  atlas,
                  id,
                  name: "",
                  size: 28,
                  class: "drop-shadow-solid",
                }),
              ),
            ),
            items.length > MAX_STORY_ICONS &&
              h.span
                .class(
                  "font-runescape text-game text-osrs-yellow solid-text-shadow",
                )
                .children(`+${items.length - MAX_STORY_ICONS}`),
          ),
        ItemsTip(h, tips, options),
      ),
  });
};

/** What the player on the stage did. */
const Story = <M>(
  h: Html.H<M>,
  options: { readonly highlight: Highlight; readonly atlas: ItemAtlasResult },
) => {
  const { highlight, atlas } = options;
  const { title, itemId, value, detail, items } = highlight;
  return h.div
    .key("story")
    .class("absolute bottom-6 left-6 max-w-[55%] @4xl:max-w-[290px]")
    .children(
      h.p.class("text-xs font-semibold text-muted-foreground").children(title),
      MemberName(h, highlight.member).class("mt-1 max-w-full text-game-xl"),
      (value || detail) &&
        h.div
          .class(
            "mt-3 flex items-center gap-x-3 font-runescape text-game leading-tight solid-text-shadow",
          )
          .children(
            itemId !== undefined &&
              !items &&
              PixelIcon(h, itemId).class("size-9"),
            h.div.children(
              value && h.p.class("text-osrs-yellow").children(value),
              detail &&
                h.p.class("text-osrs-white").children(PhraseText(h, detail)),
            ),
          ),
      items && StoryItems(h, { items, atlas }),
    );
};

const CELL =
  "relative flex min-w-0 grow basis-1/2 px-2.5 py-3.5 @lg:basis-1/3 @4xl:basis-0";

const Message = UiSchema.TaggedEnum({
  Picked: { index: Schema.Finite },
  Approached: { username: Schema.String },
  LoadedAnimation: { isAnimating: Schema.Boolean },
});

/** All of it selects, except the name, which goes to the profile. */
const HighlightCell = (
  h: Html.H<typeof Message.Type>,
  tips: TipParts,
  options: {
    readonly id: string;
    readonly index: number;
    readonly highlight: Highlight;
    readonly isPicked: boolean;
  },
) => {
  const { id, index, highlight, isPicked } = options;
  const { title, member, itemId, value, short, items } = highlight;
  const { username } = member;
  const text = value ?? short;
  return h.li
    .key(id)
    .on("pointerenter", Message.Approached({ username }))
    .on("focusin", Message.Approached({ username }))
    .class(CELL)
    .children(
      (items ? tips.trigger(h.button.id(id)) : h.button)
        .attrs({ type: "button", "aria-label": `Show ${username}, ${title}` })
        .attr("aria-pressed", `${isPicked}`)
        .on("click", Message.Picked({ index }))
        .class(
          "absolute inset-0 cursor-pointer border-t-2 border-transparent -outline-offset-2 hover:bg-muted/50 aria-pressed:border-mark aria-pressed:bg-muted",
        ),
      h.div
        .class(
          "pointer-events-none relative flex min-w-0 flex-1 flex-col justify-center gap-y-2.5 [&_a]:pointer-events-auto",
        )
        .children(
          h.div
            .class("flex items-center gap-x-2.5")
            .children(
              itemId !== undefined && PixelIcon(h, itemId).class("size-8"),
              h.div
                .class("min-w-0")
                .children(
                  h.p
                    .class("truncate text-xs text-muted-foreground")
                    .children(title),
                  text &&
                    h.p
                      .class(
                        "-my-px truncate py-px font-runescape text-game leading-5 text-osrs-yellow solid-text-shadow",
                      )
                      .children(text),
                ),
            ),
          h.div
            .class("flex min-w-0")
            .children(
              MemberName(h, member, { key: id }).class(
                "max-w-full gap-x-1! text-game",
              ),
            ),
        ),
    );
};

/** As high as a cell, or all that is below moves when those come. */
const PlaceholderCell = <M>(h: Html.H<M>, index: number) =>
  h.li
    .key(`placeholder-${index}`)
    .class(CELL, "h-25.5 flex-col justify-center gap-y-3")
    .children(Skeleton(h).class("h-8 w-28"), Skeleton(h).class("h-5 w-32"));

const Title = <M>(
  h: Html.H<M>,
  options: {
    readonly heading: "h1" | "h3";
    readonly name: string;
    readonly total: number | undefined;
    readonly branding: Branding | undefined;
  },
) => {
  const { heading, name, total, branding } = options;
  return (
    h.div
      // Or its element becomes the story once that is there.
      .key("title")
      .class("absolute inset-x-6 top-6 flex items-start gap-x-4")
      .children(
        branding?.logoUrl &&
          h.img
            .attrs({ src: branding.logoUrl, alt: "" })
            .class("size-16 shrink-0 rounded-control object-cover"),
        h.div
          .class("min-w-0")
          .children(
            h[heading]
              .class("text-page text-mark [overflow-wrap:anywhere]")
              .children(name),
            total === undefined
              ? Skeleton(h).class("h-5 w-20")
              : h.p
                  .class("mt-1 text-muted-foreground")
                  .children(plural(total, "member")),
            branding && BrandingLinks(h, branding.links),
          ),
      )
  );
};

/** The clan's standouts of the last 7 days: one player large, the rest to pick from. */
export const Spotlight = Html.component({
  name: "Spotlight",
  props: Schema.Struct({
    name: Schema.String,
    /** Left out while it is loading. */
    clan: Schema.optional(
      Schema.Struct(Struct.pick(Clan.fields, ["name", "total", "members"])),
    ),
    /**
     * Left out while they are loading. Without any, the leaders are shown.
     */
    moments: Schema.optional(Schema.Array(ClanMoment)),
    branding: Schema.optional(
      Schema.Struct({
        logoUrl: Schema.optional(Schema.String),
        bannerUrl: Schema.optional(Schema.String),
        links: ClanLinks,
      }),
    ),
    heading: Schema.Literals(["h1", "h3"]),
  }),
  model: Schema.Struct({
    picked: Schema.Finite,
    isAnimating: Schema.Boolean,
  }),
  message: Message,
  queries: { atlas: itemAtlasQuery },
  restore: false,
}).make({
  init: () => ({ picked: 0, isAnimating: true }),
  update: {
    Picked: ($, { index }) => $.evolve({ picked: index }),
    Approached: ($, { username }) => $.run(PreloadPlayer.make({ username })),
    LoadedAnimation: ($, { isAnimating }) => $.evolve({ isAnimating }),
  },
  subscriptions: () => [
    savedFlag("character-animation", (isAnimating) =>
      Message.LoadedAnimation({ isAnimating }),
    ),
  ],
  view: (h, { picked, isAnimating }) => {
    const { name, clan, moments, branding, heading } = h.props;
    const { atlas } = h.queries;
    const isPending = !clan || !moments;
    const isQuiet = !isPending && moments.length === 0;
    const highlights = isPending
      ? []
      : isQuiet
        ? clan.members.map(leaderHighlight)
        : moments.map(momentHighlight);
    const current = highlights[picked] ?? highlights[0];
    const bannerUrl = branding?.bannerUrl;
    const cells = highlights.map((highlight, index) => ({
      id: h.id("highlight", `${index}`),
      index,
      highlight,
      isPicked: highlight === current,
    }));

    return h.section
      .class(
        "@container relative isolate overflow-hidden rounded-box border bg-card",
      )
      .children(
        Background(h, bannerUrl),
        h.div.class(HEIGHT, "relative").children(
          isPending &&
            LoaderIcon(h)
              .attr("aria-label", "Loading player")
              .class(
                "absolute inset-0 m-auto size-6 animate-spin text-muted-foreground",
              ),
          h.div.class("absolute inset-0").children(
            current && [
              PlayerScene(h, {
                username: current.member.username,
                backdrop: current.member.perks?.backdrop,
                isAnimating,
                framing: "wide",
              }),
              PlayerSceneLoader(h),
            ],
          ),
          Title(h, {
            heading,
            name: clan?.name ?? name,
            total: clan?.total,
            branding,
          }),
          current && Story(h, { highlight: current, atlas }),
          current &&
            !isQuiet &&
            h.p
              // The list below has it as its name.
              .attr("aria-hidden", "true")
              .class(
                "absolute bottom-2.5 right-2.5 flex items-center gap-x-1.5 rounded-control px-2 py-1 text-xs text-muted-foreground",
                bannerUrl && "bg-background/80",
              )
              .children(ClockIcon(h).class("size-3.5"), "Last 7 days"),
        ),
        Tips(h, {
          key: "cells",
          props: {},
          view: (tips) =>
            h.div.children(
              h.ul
                .attr("aria-label", isQuiet ? "Clan leadership" : "Last 7 days")
                .class(
                  "relative flex flex-wrap",
                  bannerUrl ? "bg-background/85" : "border-t",
                )
                .children(
                  isPending &&
                    PLACEHOLDERS.map((index) => PlaceholderCell(h, index)),
                  cells.map((cell) => HighlightCell(h, tips, cell)),
                ),
              ItemsTip(h, tips, {
                items: cells.find(({ id }) => id === tips.shownId)?.highlight
                  .items,
                atlas,
              }),
            ),
        }),
      );
  },
});
