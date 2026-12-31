import { Schema } from "effect";
import { Command, Query, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "./button.ts";

export const TryAgainButton = <M>(
  h: Html.H<M>,
  options: { readonly isAsking: boolean },
) =>
  h.button
    .attr("type", "button")
    .disabled(options.isAsking)
    .class(buttonClass({ variant: "outline" }))
    .children(options.isAsking ? "Loading..." : "Try again");

/** In place of a part of the page that couldn't be loaded. */
export const NotLoaded = <M, R = never>(
  h: Html.H<M>,
  text: string,
  tryAgain: View.Content<M, R>,
) =>
  h.div
    .class(
      "flex flex-col items-center gap-y-4 py-16 text-center text-sm text-muted-foreground",
    )
    .children(text, tryAgain);

const Message = UiSchema.TaggedEnum({ Clicked: {} });

/**
 * Asks again for what a query couldn't load. The page stays, as reloading it
 * without a connection would lose it.
 */
export const tryAgainFor = (query: Query.Query.Any) => {
  const AskAgain = Command.make("AskAgain", {}, () => Query.invalidate(query));
  return Html.component({
    name: "TryAgain",
    props: Schema.Struct({ isAsking: Schema.Boolean }),
    model: Schema.Null,
    message: Message,
  }).make({
    init: () => null,
    update: ($) => $.run(AskAgain.make().pipe(Command.asNoop)),
    view: (h) => TryAgainButton(h, h.props).on("click", Message.Clicked()),
  });
};
