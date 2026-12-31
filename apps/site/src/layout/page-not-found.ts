import type { Html } from "effect/ui/html";

import { SearchIcon } from "@runeprofile/ui/icons";

import { HomeLink } from "./home-link.ts";
import { MessagePage } from "./message-page.ts";

export const PageNotFound = <M>(h: Html.H<M>) =>
  MessagePage(h, {
    status: 404,
    icon: SearchIcon,
    title: "Page not found",
    actions: HomeLink(h),
  });
