import type { Html } from "effect/ui/html";

import { CLAN_LINKS, CLAN_LINK_KINDS } from "@runeprofile/runescape/clan-page";
import { boxClass } from "@runeprofile/ui/box";
import { linkClass } from "@runeprofile/ui/button";
import { Facts } from "@runeprofile/ui/facts";
import { WarningIcon } from "@runeprofile/ui/icons";
import { plural } from "@runeprofile/ui/numbers";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { Person } from "../components/person.ts";
import { outside } from "../components/profile-link.ts";
import { AppRoute } from "../routes.ts";
import { ApproveButton, BlockButton, UnblockButton } from "./actions.ts";
import type { SentPage } from "./clan-pages-api.ts";
import { noticesOf, supportText } from "./support-text.ts";

const STATUS = {
  pending: ["Waits for you", "warning"],
  approved: ["Approved", "success"],
  blocked: ["Taken down", "danger"],
} as const;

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
        src: `/api/clan-pages/images/${encodeURIComponent(file)}`,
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
  const { accountId, clanName, memberCount, status, updatedAt } = page;
  const seen = { accountId, clanName, updatedAt };
  const notices = noticesOf(page);
  return h.div.class("flex flex-col gap-4").children(
    h.div
      .class("flex gap-3")
      .children(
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
      h.div
        .key("notices")
        .class(
          "flex items-start gap-3 rounded-box border border-warning/30 bg-warning/10 px-4 py-3",
        )
        .children(
          WarningIcon(h).class("mt-0.5 size-4 shrink-0 text-warning"),
          h.div.children(
            notices.map((notice) => h.p.key(notice).children(notice)),
          ),
        ),
    h.div.class("flex flex-wrap items-center gap-2").children(
      status === "pending" &&
        ApproveButton(h, { key: `approve ${accountId}`, props: seen }),
      status === "blocked"
        ? UnblockButton(h, { key: `unblock ${accountId}`, props: seen })
        : BlockButton(h, {
            key: `block ${accountId}`,
            props: { ...seen, status },
          }),
    ),
  );
};

export const SentPageBox = <M>(h: Html.H<M>, page: SentPage) => {
  const { accountId, clanName, status } = page;
  const [text, color] = STATUS[status];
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
