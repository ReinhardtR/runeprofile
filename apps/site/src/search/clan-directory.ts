import { Array, Option, type Scope } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Query, View } from "effect/ui";
import type { Html } from "effect/ui/html";

import {
  type ListedClan,
  SMALLEST_LISTED,
  type SupportingClan,
} from "@runeprofile/contract/site/search";
import { listClass } from "@runeprofile/ui/box";
import { NotLoaded } from "@runeprofile/ui/nothing";
import { formatNumber, plural } from "@runeprofile/ui/numbers";
import { Pages } from "@runeprofile/ui/pages";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { TryAgainButton } from "@runeprofile/ui/try-again";

import { clanImageUrl } from "../clan/branding.ts";
import { MoreButton } from "../components/more-button.ts";
import { AppRoute } from "../routes.ts";
import { ClanTile } from "./clan-tile.ts";
import { ClanHeart, activeThisWeek } from "./rows.ts";

const hrefOf = (name: string) => AppRoute.Clan.href({ params: { name } });

const Heading = <M>(h: Html.H<M>) =>
  h.h2.class("flex items-center gap-2 text-title");

const CARDS = "mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3";
const CARD_HEIGHT = "h-37.25 sm:h-43.25";
const CARD = "overflow-hidden rounded-box border bg-card";
const BANNER = "h-20 sm:h-26";
/** Full rows, whether there are one, two or three beside each other. */
const CARDS_PER_PAGE = 6;

const Card = <M>(h: Html.H<M>, clan: SupportingClan) => {
  const { name, logo, members, active } = clan;
  const banner = clanImageUrl(clan.banner);
  // Without a banner, their logo still gives the card a color of its own.
  const picture = banner ?? clanImageUrl(logo);
  return h.a
    .attr("href", hrefOf(name))
    .class(CARD, CARD_HEIGHT, "group hover:border-border-strong")
    .children(
      h.div
        .class(BANNER, "overflow-hidden bg-picked/50")
        .children(
          picture &&
            h.img
              .attrs({ src: picture, alt: "", loading: "lazy" })
              .class(
                "size-full object-cover",
                !banner && "scale-150 opacity-50 blur-xl",
              ),
        ),
      h.div
        .class("relative flex items-end gap-4 px-4 pb-4")
        .children(
          h.div
            .class("-mt-4 rounded-control ring-4 ring-card")
            .children(
              ClanTile(h, { name, logo, isSupporter: true, size: "large" }),
            ),
          h.div
            .class("min-w-0 pt-3")
            .children(
              h.p
                .class("flex items-center gap-1.5 text-title")
                .children(
                  h.span.class("truncate group-hover:underline").children(name),
                  ClanHeart(h),
                ),
              h.p
                .class("mt-0.5 truncate text-xs text-muted-foreground")
                .children(
                  `${plural(members, "member")} · ${activeThisWeek(active)}`,
                ),
            ),
        ),
    );
};

const COLUMNS =
  "grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 *:nth-2:w-16 *:nth-3:w-16 sm:*:nth-2:w-24 sm:*:nth-3:w-36 [&>:not(:first-child)]:text-right";

const Line = <M>(h: Html.H<M>, { name, members, active }: ListedClan) =>
  h.li.key(name).children(
    h.a
      .attr("href", hrefOf(name))
      .class(COLUMNS, "group min-h-14 tabular-nums hover:bg-muted/60")
      .children(
        h.span
          .class("flex min-w-0 items-center gap-3 font-semibold")
          .children(
            ClanTile(h, { name }),
            h.span.class("truncate group-hover:underline").children(name),
          ),
        h.span.children(
          formatNumber(members),
          h.span.class("sr-only").children(" members"),
        ),
        h.span.children(
          formatNumber(active),
          h.span.class("sr-only").children(" active this week"),
        ),
      ),
  );

const Supporters = <M>(
  h: Html.H<M>,
  options: {
    /** Left out while they load. */
    readonly clans: ReadonlyArray<SupportingClan> | undefined;
    readonly page: number;
    readonly onPage: (page: number) => M;
  },
) => {
  const { clans, onPage } = options;
  const total = clans?.length ?? 0;
  const page = Math.min(
    options.page,
    Math.max(1, Math.ceil(total / CARDS_PER_PAGE)),
  );
  const shown = clans?.slice(
    (page - 1) * CARDS_PER_PAGE,
    page * CARDS_PER_PAGE,
  );
  // So the last page is as high as the others.
  const isShort = page > 1 && shown && shown.length < CARDS_PER_PAGE;
  return h.section.children(
    h.div
      .class("mb-3 flex min-h-control items-center justify-between gap-2")
      .children(
        Heading(h).children("Supporters", ClanHeart(h)),
        Pages(h, {
          page,
          perPage: CARDS_PER_PAGE,
          total,
          isInHeading: true,
          onPick: onPage,
        }),
      ),
    h.div
      .class(CARDS)
      .children(
        shown?.map((clan) => Card(h, clan).key(clan.name)) ??
          Array.range(1, 3).map((n) =>
            Skeleton(h).key(`${n}`).class(CARD_HEIGHT, "rounded-box"),
          ),
        isShort &&
          Array.range(shown.length + 1, CARDS_PER_PAGE).map((n) =>
            h.div.key(`no clan ${n}`).class(CARD_HEIGHT),
          ),
      ),
  );
};

interface Loaded {
  readonly items: ReadonlyArray<ListedClan>;
  readonly more: Query.More<unknown>;
}

/** Clans to look through, the ones that support us first. */
export const ClanDirectory = <M>(
  h: Html.H<M>,
  options: {
    readonly supporting: AsyncResult.AsyncResult<
      { readonly clans: ReadonlyArray<SupportingClan> },
      unknown
    >;
    readonly supportersPage: number;
    readonly onSupportersPage: (page: number) => M;
    readonly clans: AsyncResult.AsyncResult<Loaded, unknown>;
    readonly onMore: M;
    readonly onTryAgain: M;
  },
): View.Input<M, Scope.Scope> => {
  const { onMore, onTryAgain } = options;
  const supporting = Option.getOrUndefined(
    AsyncResult.value(options.supporting),
  )?.clans;
  const clans = Option.getOrUndefined(AsyncResult.value(options.clans));
  if (!clans && AsyncResult.isFailure(options.clans)) {
    return NotLoaded(
      h,
      "Couldn't load the clans",
      TryAgainButton(h, { isAsking: options.clans.waiting }).on(
        "click",
        onTryAgain,
      ),
    );
  }
  return [
    supporting?.length !== 0 &&
      !AsyncResult.isFailure(options.supporting) &&
      Supporters(h, {
        clans: supporting,
        page: options.supportersPage,
        onPage: options.onSupportersPage,
      }),
    h.section.children(
      // The ones above it aren't in it.
      Heading(h)
        .class("mb-3")
        .children(supporting?.length === 0 ? "All clans" : "Other clans"),
      h.div
        .class(listClass, "mb-3")
        .children(
          h.div
            .class(COLUMNS, "py-2 text-xs text-faint-foreground")
            .attr("aria-hidden", "true")
            .children(
              h.span.children("Clan"),
              h.span.children("Members"),
              h.span.children("Active this week"),
            ),
          clans
            ? h.ul
                .class("divide-y divide-line")
                .children(clans.items.map((clan) => Line(h, clan)))
            : Array.range(1, 10).map((n) =>
                h.div
                  .key(`${n}`)
                  .class("flex h-14 items-center gap-3 px-4")
                  .children(
                    Skeleton(h).class("size-8.5"),
                    Skeleton(h).class("h-4 w-40"),
                  ),
              ),
        ),
      clans && MoreButton(h, { more: clans.more, onClick: onMore }),
      h.p
        .class("mt-3 text-muted-foreground")
        .children(
          `Clans with fewer than ${SMALLEST_LISTED} members aren't in this list. Search for the name to find one.`,
        ),
    ),
  ];
};
