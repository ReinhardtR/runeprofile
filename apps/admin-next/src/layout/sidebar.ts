import type { Html } from "effect/ui/html";

import { AppRoute } from "../routes.ts";

const PAGES = [
  { tag: "Home", label: "Home", href: AppRoute.Home.href() },
  { tag: "Accounts", label: "Accounts", href: AppRoute.Accounts.href() },
  { tag: "Bans", label: "Bans", href: AppRoute.Bans.href() },
  {
    tag: "PendingNames",
    label: "Pending names",
    href: AppRoute.PendingNames.href(),
  },
  { tag: "ClanPages", label: "Clan pages", href: AppRoute.ClanPages.href() },
  { tag: "ApiKeys", label: "API keys", href: AppRoute.ApiKeys.href() },
  {
    tag: "Duplicates",
    label: "Duplicate activities",
    href: AppRoute.Duplicates.href(),
  },
  {
    tag: "Discrepancies",
    label: "Item discrepancies",
    href: AppRoute.Discrepancies.href(),
  },
  { tag: "Models", label: "Models", href: AppRoute.Models.href() },
  { tag: "Icons", label: "Icons", href: AppRoute.Icons.href() },
  {
    tag: "Simulator",
    label: "Discord simulator",
    href: AppRoute.Simulator.href(),
  },
];

const PARENTS: Partial<Record<AppRoute["_tag"], AppRoute["_tag"]>> = {
  Activities: "Accounts",
  Items: "Accounts",
};

export const Sidebar = <M>(h: Html.H<M>, open: AppRoute["_tag"]) =>
  h.nav.class("sidebar").children(
    h.strong.class("px-2 pb-2").children("RuneProfile admin"),
    PAGES.map(({ href, label, tag }) =>
      h.a
        .key(tag)
        .class("sidebar-link")
        .attrs({
          href,
          "aria-current": tag === (PARENTS[open] ?? open) ? "page" : undefined,
        })
        .children(label),
    ),
  );
