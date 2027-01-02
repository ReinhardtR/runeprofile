import { HtmlSubscription } from "effect/ui/html";

/** Ctrl+K, or Cmd+K on a Mac, wherever someone is. */
export const searchShortcut = <const M>(message: M) =>
  HtmlSubscription.shortcuts([
    { key: "k", mod: true, whileTyping: true, whileModal: true, message },
  ]);
