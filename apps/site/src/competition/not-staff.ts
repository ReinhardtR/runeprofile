import { Cause, Option } from "effect";
import type { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { boxClass } from "@runeprofile/ui/box";
import { UsersIcon } from "@runeprofile/ui/icons";
import { NotLoaded, Nothing } from "@runeprofile/ui/nothing";

import { messageOf } from "../customize/api.ts";

/** For who isn't logged in, or can't change this. */
export const NotStaff = <M>(h: Html.H<M>, title: string, more = "") =>
  h.div.class("flex flex-col gap-y-5").children(
    h.h1.class("text-page text-mark").children(title),
    h.div.class(boxClass).children(
      Nothing(h, "Only the owner of a clan and their staff can do this", {
        icon: UsersIcon,
        hint: `If that's you, log in with the Customize Clan button in the RuneProfile plugin, and come back to this page. ${more}`,
      }),
    ),
  );

export const FailedToLoad = <M, R = never>(
  h: Html.H<M>,
  { cause }: AsyncResult.Failure<unknown, Parameters<typeof messageOf>[0]>,
  tryAgain: View.Content<M, R>,
) =>
  NotLoaded(
    h,
    Option.match(Cause.findErrorOption(cause), {
      onNone: () => "Something went wrong. Please try again.",
      onSome: messageOf,
    }),
    tryAgain,
  );
