import type { Html } from "effect/ui/html";

import { CLAN_LINKS, CLAN_LINK_KINDS } from "@runeprofile/runescape/clan-page";

import { toMinute } from "../api/timestamp.ts";
import { ApproveButton, BlockButton, UnblockButton } from "./actions.ts";
import type { SentPage } from "./clan-pages-api.ts";
import { otherOwnersText, ownerText, supportText } from "./support-text.ts";

const outside = { target: "_blank", rel: "noopener noreferrer nofollow" };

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
        .class("picture hint grid place-items-center", size)
        .children(`No ${label}`)
    : h.img.class("picture object-cover", size).attrs({
        src: `https://api.runeprofile.com/clan-images/${encodeURIComponent(file)}`,
        alt: label,
      });
};

export const SentPageCard = <M>(h: Html.H<M>, page: SentPage) => {
  const { accountId, clanName, memberCount, status, updatedAt, username } =
    page;
  const seen = { accountId, clanName, updatedAt };
  return h.article
    .key(accountId)
    .class("card flex items-start gap-6")
    .children(
      h.div
        .class("flex gap-3")
        .children(
          Picture(h, { file: page.logo, label: "logo", size: "size-24" }),
          Picture(h, { file: page.banner, label: "banner", size: "h-24 w-40" }),
        ),
      h.div.class("flex grow flex-col gap-1").children(
        h.h2.class("row title").children(
          h.a
            .class("link")
            .attrs({
              href: `https://runeprofile.com/clan/${encodeURIComponent(clanName)}`,
              ...outside,
            })
            .children(clanName),
          h.span.class("badge").children(status),
        ),
        h.p(
          "From ",
          h.a
            .class("link")
            .attrs({
              href: `https://runeprofile.com/${encodeURIComponent(username)}`,
              ...outside,
            })
            .children(username),
          `, last synced ${toMinute(page.lastSyncedAt)} UTC, sent ${toMinute(updatedAt)} UTC`,
        ),
        h.p
          .class("hint")
          .children(
            `${memberCount} ${memberCount === 1 ? "member" : "members"} on RuneProfile. ${supportText(page)}`,
          ),
        h.p.class("error").children(ownerText(page)),
        page.replaces !== null &&
          status === "pending" &&
          h.p
            .key("replaces")
            .class("error")
            .children(
              `The version by ${page.replaces} is approved now. Approving this one replaces it.`,
            ),
        h.p.class("error").children(otherOwnersText(page)),
        h.ul(
          CLAN_LINK_KINDS.map((kind) => {
            const link = page.links[kind];
            return (
              link !== undefined &&
              h.li.key(kind).children(
                `${CLAN_LINKS[kind].label}: `,
                h.a
                  .class("link break-all")
                  .attrs({ href: link, ...outside })
                  .children(link),
              )
            );
          }),
        ),
      ),
      h.div
        .class("row")
        .children(
          status === "pending" &&
            ApproveButton(h, { key: "approve", props: seen }),
          status === "blocked"
            ? UnblockButton(h, { key: "unblock", props: seen })
            : BlockButton(h, { key: "block", props: { ...seen, status } }),
        ),
    );
};
