import hiscoresIcon from "#assets/icons/hiscores.png";
import logo from "#assets/misc/logo.webp";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { DialogTrigger } from "effect/ui/kit";

import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape";

import { brokenPage, page, preloading } from "../../browser/page.ts";
import { buttonClass } from "../../components/button.ts";
import {
  DISCORD_INVITE_URL,
  PATREON_URL,
  newTab,
} from "../../components/external-links.ts";
import {
  ActivityIcon,
  BotIcon,
  ChartIcon,
  CloseIcon,
  DiscordIcon,
  LoaderIcon,
  PatreonIcon,
  SearchIcon,
} from "../../components/icons.ts";
import { Tips } from "../../components/tips.ts";
import { AppRoute } from "../../routes.ts";
import {
  PlayerSearch,
  PlayerSearchMessage,
} from "../../search/player-search.ts";
import { GetHiscores } from "../queries.ts";
import { HiscoresList } from "./hiscores-list.ts";
import { SideSheet } from "./side-sheet.ts";

const ActivityFeed = page("ActivityFeed", () =>
  import("../activities/activity-feed.ts").then(
    (module) => module.ActivityFeed,
  ),
);
const PreloadActivityFeed = preloading("PreloadActivityFeed", ActivityFeed);

const Sheet = Schema.Literals(["activities", "hiscores"]);

const Message = UiSchema.TaggedEnum({
  PressedSheet: { sheet: Sheet },
  RequestedClose: { sheet: Sheet },
  PressedSearch: {},
});

const BUTTON = `${buttonClass({ variant: "none", size: "none" })} relative size-14 shrink-0 text-primary-foreground shadow`;
const PLAIN = "bg-accent hover:bg-secondary";

const Cover = <M>(h: Html.H<M>, icon: ReturnType<typeof CloseIcon<M>>) =>
  h.div
    .class(
      "absolute inset-0 flex items-center justify-center rounded-md bg-black/60",
    )
    .children(icon.class("size-8"));

/** Always beside the profile: more about the player, and the rest of the site. */
export const SideRail = Html.component({
  name: "SideRail",
  props: Schema.Struct({
    username: Schema.String,
    /** Left out while the player is loading. */
    accountTypeId: Schema.optional(Schema.Finite),
  }),
  model: Schema.Struct({ sheet: Schema.NullOr(Sheet) }),
  message: Message,
  reads: { search: PlayerSearch },
  queries: {
    hiscores: {
      query: GetHiscores,
      args: ({ props: { username, accountTypeId } }) =>
        accountTypeId === undefined
          ? undefined
          : {
              params: {
                username,
                leaderboard: getHiscoreLeaderboardForAccountType(accountTypeId),
              },
            },
    },
  },
  restore: false,
}).make({
  init: () => ({ sheet: null }),
  update: {
    PressedSheet: ($, { sheet }) => ({
      sheet: $.model.sheet === sheet ? null : sheet,
    }),
    RequestedClose: ($, { sheet }) =>
      $.model.sheet === sheet ? { sheet: null } : $.model,
    PressedSearch: ($) =>
      $.send(PlayerSearch, PlayerSearchMessage.OpenedSearch()),
  },
  view: (h, { sheet }) => {
    const { username } = h.props;
    const { hiscores } = h.queries;
    const hasFailed = AsyncResult.isFailure(hiscores);
    const sheetId = (sheet: typeof Sheet.Type) => h.id("sheet", sheet);
    const tipId = (name: string) => h.id("button", name);

    const tipOf: Record<string, string> = {
      [tipId("home")]: "Home page",
      [tipId("progress")]: "Progress over time",
      [tipId("activities")]:
        sheet === "activities"
          ? "Close Activities panel"
          : "Open Activities panel",
      [tipId("hiscores")]: hasFailed
        ? "Hiscores not found"
        : sheet === "hiscores"
          ? "Close Hiscores panel"
          : "Open Hiscores panel",
      [tipId("search")]: "Search for a player",
      [tipId("bot")]: "Discord Bot",
      [tipId("discord")]: "Join the Discord",
      [tipId("patreon")]: "Support on Patreon",
    };

    const Rail = Tips(h, {
      props: { side: "left" },
      view: (tips) => {
        const Link = (name: string, attrs: Record<string, string>) =>
          tips
            .trigger(h.a.id(tipId(name)))
            .attrs({ "aria-label": tipOf[tipId(name)], ...attrs })
            .class(BUTTON);
        const SheetButton = (name: typeof Sheet.Type) =>
          tips
            .trigger(
              DialogTrigger(h, {
                element: h.button.id(tipId(name)),
                props: { open: sheet === name, popupId: sheetId(name) },
                onPress: Message.PressedSheet({ sheet: name }),
              }),
            )
            .attrs({ type: "button", "aria-label": tipOf[tipId(name)] })
            .class(BUTTON, sheet === name ? "bg-secondary" : PLAIN);

        return h.div.class("z-50 w-16 bg-card").children(
          h.div
            .class(
              "sticky top-0 flex h-dvh flex-col items-center gap-y-2 overflow-y-auto px-1 py-2 scrollbar-hide",
            )
            .children(
              Link("home", { href: AppRoute.Home.href({}) })
                .class(PLAIN)
                .children(
                  h.img.attrs({ src: logo, alt: "" }).class("size-full"),
                ),
              Link("progress", {
                href: AppRoute.Progress.href({ params: { username } }),
              })
                .class(PLAIN)
                .children(
                  ChartIcon(h).class("size-6 stroke-secondary-foreground"),
                ),
              SheetButton("activities").children(
                ActivityIcon(h).class("size-6 stroke-secondary-foreground"),
              ),
              (hasFailed
                ? tips
                    .trigger(h.button.id(tipId("hiscores")))
                    .attrs({
                      type: "button",
                      "aria-label": tipOf[tipId("hiscores")],
                    })
                    .class(BUTTON, PLAIN, "cursor-not-allowed!")
                : SheetButton("hiscores").disabled(
                    AsyncResult.isInitial(hiscores),
                  )
              ).children(
                h.img.attrs({
                  src: hiscoresIcon,
                  alt: "",
                  width: "24",
                  height: "24",
                }),
                AsyncResult.isInitial(hiscores) &&
                  Cover(h, LoaderIcon(h).class("animate-spin")),
                hasFailed && Cover(h, CloseIcon(h).class("stroke-destructive")),
              ),
              tips
                .trigger(h.button.id(tipId("search")))
                .attrs({ type: "button", "aria-label": tipOf[tipId("search")] })
                .on("click", Message.PressedSearch())
                .class(
                  BUTTON,
                  "mt-auto",
                  h.reads.search.isOpen ? "bg-secondary" : PLAIN,
                )
                .children(
                  SearchIcon(h).class("size-6 stroke-secondary-foreground"),
                ),
              Link("bot", { href: AppRoute.DiscordBot.href() })
                .class(PLAIN, "hover:text-secondary-foreground")
                .children(BotIcon(h).class("size-6")),
              Link("discord", { href: DISCORD_INVITE_URL, ...newTab })
                .class(
                  "bg-primary hover:bg-secondary hover:text-secondary-foreground",
                )
                .children(DiscordIcon(h).class("size-6")),
              Link("patreon", { href: PATREON_URL, ...newTab })
                .class("bg-secondary hover:bg-secondary/80")
                .children(PatreonIcon(h).class("size-6")),
            ),
          tips
            .positioner(h.div)
            .children(
              tips.shownId && tips.popup(h.div).children(tipOf[tips.shownId]),
            ),
        );
      },
    });

    const SheetSpace = h.div.class(
      "pointer-events-none absolute inset-y-0 right-16 z-40 flex",
    );

    return h.div
      .class("contents")
      .onMount(PreloadActivityFeed())
      .children(
        Rail,
        SheetSpace.children(
          SideSheet(h, {
            key: "hiscores",
            props: { id: sheetId("hiscores"), isOpen: sheet === "hiscores" },
            onEmit: () => Message.RequestedClose({ sheet: "hiscores" }),
            view: ({ portal, popup, title }) =>
              h.div
                .class("contents")
                .children(
                  portal(h.div)?.children(
                    popup(h.div).children(
                      title(h.h2).children("Hiscores"),
                      AsyncResult.isSuccess(hiscores) &&
                        HiscoresList(h, hiscores.value),
                    ),
                  ),
                ),
          }),
        ),
        SheetSpace.children(
          SideSheet(h, {
            key: "activities",
            props: {
              id: sheetId("activities"),
              isOpen: sheet === "activities",
            },
            onEmit: () => Message.RequestedClose({ sheet: "activities" }),
            view: ({ portal, popup, title }) =>
              h.div.class("contents").children(
                portal(h.div)?.children(
                  popup(h.div).children(
                    title(h.h2).children("Activities"),
                    ActivityFeed(h, {
                      props: { username },
                      fallback: brokenPage(h, ActivityFeed),
                    }),
                  ),
                ),
              ),
          }),
        ),
      );
  },
});
