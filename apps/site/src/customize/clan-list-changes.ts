import type { Html } from "effect/ui/html";

import type { ClanSyncChanges } from "@runeprofile/contract/site/customize";
import { listClass } from "@runeprofile/ui/box";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { ChevronRightIcon } from "@runeprofile/ui/icons";
import { clanRankIcon } from "@runeprofile/ui/sprites";

import { AppRoute } from "../routes.ts";
import { titlesOf } from "./clan-list-words.ts";

type Rank = ClanSyncChanges["leavers"][number]["before"];

const RankName = <M>(h: Html.H<M>, { icon, title }: Rank) =>
  h.span.class("inline-flex min-w-0 items-center gap-1").children(
    GameIcon(h, {
      src: clanRankIcon(`${icon}`),
      alt: "",
      size: 13,
      class: "shrink-0",
    }),
    h.span.class("truncate").children(title ?? "No rank"),
  );

const Players = <M>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    readonly players: ReadonlyArray<{
      readonly username: string;
      readonly before: Rank;
      /** Left out for who leaves. */
      readonly after?: Rank;
    }>;
  },
) =>
  options.players.length > 0 &&
  h.div.class("flex flex-col gap-2").children(
    h.h3.class("text-xs text-muted-foreground").children(options.title),
    h.ul.class(listClass, "max-h-72 overflow-y-auto").children(
      options.players.map(({ username, before, after }) =>
        h.li
          .key(username)
          .class(
            "flex flex-wrap items-center justify-between gap-x-3 px-3 py-1.5",
          )
          .children(
            h.a
              .attr("href", AppRoute.Profile.href({ params: { username } }))
              .class("truncate underline-offset-4 hover:underline")
              .children(username),
            h.span
              .class(
                "flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground",
              )
              .children(
                RankName(h, before),
                after && [
                  ChevronRightIcon(h).class("size-3 shrink-0"),
                  h.span.class("sr-only").children("becomes"),
                  RankName(h, after),
                ],
              ),
          ),
      ),
    ),
  );

/** Who leaves, and whose rank changes. */
export const Changes = <M>(
  h: Html.H<M>,
  options: { readonly changes: ClanSyncChanges; readonly isDone: boolean },
) => {
  const { changes, isDone } = options;
  const titles = titlesOf(changes, isDone);
  return [
    Players(h, { title: titles.leavers, players: changes.leavers }),
    Players(h, { title: titles.rankChanges, players: changes.rankChanges }),
  ];
};
