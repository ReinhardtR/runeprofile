import type { Html } from "effect/ui/html";

import { CLAN_LINKS, CLAN_LINK_KINDS } from "@runeprofile/runescape/clan-page";
import { boxClass } from "@runeprofile/ui/box";
import { linkClass } from "@runeprofile/ui/button";
import { Facts } from "@runeprofile/ui/facts";
import { Note } from "@runeprofile/ui/note";
import { plural } from "@runeprofile/ui/numbers";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { knownAs } from "../accounts/known-as.ts";
import { DECISIONS } from "../components/decisions.ts";
import { outside } from "../components/outside.ts";
import { Person } from "../components/person.ts";
import { AppRoute } from "../routes.ts";
import { ApproveButton, BlockButton, UnblockButton } from "./actions.ts";
import type { SentPage } from "./clan-pages-api.ts";
import {
  canBeApproved,
  isEmpty,
  noticesOf,
  supportText,
} from "./support-text.ts";

const STATUS = {
  pending: ["Waits for you", "warning"],
  approved: ["Approved", "success"],
  replaced: ["Replaced", "plain"],
  blocked: ["Taken down", "danger"],
} as const;

/** Once we took it down, and allowed it again. */
const NOT_SENT_AGAIN = ["Not sent in again yet", "plain"] as const;

export const clanImage = (file: string): string =>
  `/api/clan-pages/images/${encodeURIComponent(file)}`;

const Picture = <M>(
  h: Html.H<M>,
  options: {
    readonly file: string | null;
    readonly label: string;
    readonly size: string;
  },
) => {
  const { file, label, size } = options;
  return file === null
    ? h.div
        .class(
          "grid shrink-0 place-items-center rounded-control bg-sunken text-faint-foreground",
          size,
        )
        .children(`No ${label}`)
    : h.img.class("shrink-0 rounded-control object-cover", size).attrs({
        src: clanImage(file),
        alt: `The ${label}`,
      });
};

const linksOf = <M>(h: Html.H<M>, { links }: SentPage) =>
  CLAN_LINK_KINDS.flatMap((kind) => {
    const link = links[kind];
    return link === undefined
      ? []
      : [
          [
            CLAN_LINKS[kind].label,
            h.a
              .class(linkClass, "break-all")
              .attrs({
                href: link,
                ...outside,
                rel: `${outside.rel} nofollow`,
              })
              .children(link),
          ] as const,
        ];
  });

/** What someone sent in, and what speaks for and against it. */
export const SentPageView = <M>(h: Html.H<M>, page: SentPage) => {
  const { accountId, clanName, memberCount, replaces, status, updatedAt } =
    page;
  const from = knownAs(page);
  const seen = { accountId, clanName, updatedAt, status, from };
  const notices = noticesOf(page);
  return h.div.class("flex flex-col gap-4").children(
    h.div.class("flex gap-3").children(
      Picture(h, { file: page.logo, label: "logo", size: "size-28" }),
      Picture(h, {
        file: page.banner,
        label: "banner",
        size: "h-28 min-w-0 grow",
      }),
    ),
    Facts(h, [
      [
        "From",
        h.span
          .class("flex flex-wrap items-center gap-x-2")
          .children(Person(h, page), TimeAgo(h, updatedAt)),
      ],
      ["Clan", plural(memberCount, "member")],
      ["Support", supportText(page)],
      ...linksOf(h, page),
    ]),
    notices.length > 0 &&
      Note(h, {
        variant: "warning",
        children: notices.map((notice) => h.p.key(notice).children(notice)),
      }).key("notices"),
    h.div
      .class("flex flex-wrap items-center gap-2")
      .attr(DECISIONS, "")
      .children(
        canBeApproved(page) &&
          ApproveButton(h, {
            key: `approve ${accountId}`,
            props: { ...seen, replaces },
          }),
        status === "blocked"
          ? UnblockButton(h, { key: `unblock ${accountId}`, props: seen })
          : BlockButton(h, { key: `block ${accountId}`, props: seen }),
      ),
  );
};

export const SentPageBox = <M>(h: Html.H<M>, page: SentPage) => {
  const { accountId, clanName, status } = page;
  const [text, color] =
    status === "replaced" && isEmpty(page) ? NOT_SENT_AGAIN : STATUS[status];
  return h.section
    .key(accountId)
    .class(boxClass, "flex flex-col gap-4")
    .children(
      h.h2.class("flex items-center gap-2 text-title").children(
        h.a
          .class("underline-offset-4 hover:underline")
          .attr("href", AppRoute.Clan.href({ params: { name: clanName } }))
          .children(clanName),
        Tag(h, text, color),
      ),
      SentPageView(h, page),
    );
};
