import type { Html } from "effect/ui/html";

import type { ClanSyncChanges } from "@runeprofile/contract/site/customize";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { ChevronRightIcon } from "@runeprofile/ui/icons";
import { clanRankIcon } from "@runeprofile/ui/sprites";

import { MemberName, type MembersByName } from "./member-name.ts";

type Rank = ClanSyncChanges["leavers"][number]["before"];

const RankName = <M>(h: Html.H<M>, { icon, title }: Rank) =>
  h.span.class("inline-flex min-w-0 items-center gap-1.5").children(
    GameIcon(h, {
      src: clanRankIcon(`${icon}`),
      alt: "",
      size: 15,
      class: "shrink-0",
    }),
    h.span.class("truncate").children(title ?? "No rank"),
  );

const Players = <M>(
  h: Html.H<M>,
  options: {
    readonly id: number;
    readonly title: string;
    readonly isBad?: boolean;
    readonly members: MembersByName;
    readonly players: ReadonlyArray<{
      readonly username: string;
      readonly before: Rank;
      /** Left out for who leaves. */
      readonly after?: Rank;
    }>;
  },
) => {
  const { id, title, isBad = false, members, players } = options;
  return (
    players.length > 0 &&
    h.section
      .key(title)
      .class("min-w-0")
      .children(
        h.h3
          .class("mb-1 font-semibold", isBad ? "text-danger" : "text-mark")
          .children(title),
        h.ul
          .class("max-h-144 divide-y divide-line overflow-y-auto pr-4")
          .children(
            players.map(({ username, before, after }) =>
              h.li
                .key(username)
                .class(
                  "flex min-h-row flex-wrap items-center justify-between gap-x-6 gap-y-1.5 py-3",
                )
                .children(
                  h.div
                    .class("flex max-w-full min-w-0")
                    .children(
                      MemberName(h, { username, members, in: `${id}` }),
                    ),
                  h.span
                    .class(
                      "flex min-w-0 items-center gap-2 text-muted-foreground",
                    )
                    .children(
                      RankName(h, before),
                      after && [
                        ChevronRightIcon(h).class("size-3.5 shrink-0"),
                        h.span.class("sr-only").children("becomes"),
                        RankName(h, after),
                      ],
                    ),
                ),
            ),
          ),
      )
  );
};

/** Who leaves, and whose rank changes. */
export const Changes = <M>(
  h: Html.H<M>,
  options: {
    readonly id: number;
    readonly changes: ClanSyncChanges;
    readonly isDone: boolean;
    readonly members: MembersByName;
  },
) => {
  const { id, changes, isDone, members } = options;
  const { leavers, rankChanges } = changes;
  return leavers.length + rankChanges.length === 0
    ? h.p.children(
        isDone
          ? "Nobody left, and no rank changed."
          : "Nobody leaves, and no rank changes.",
      )
    : h.div.class("grid items-start gap-x-10 gap-y-5 md:grid-cols-2").children(
        Players(h, {
          id,
          title: isDone ? "Left" : "Leave",
          isBad: true,
          members,
          players: leavers,
        }),
        Players(h, { id, title: "New rank", members, players: rankChanges }),
      );
};
