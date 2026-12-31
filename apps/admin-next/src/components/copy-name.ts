import type { Html } from "effect/ui/html";

import { CopyButton } from "@runeprofile/ui/copy-button";

import { type Someone, knownAs } from "../accounts/known-as.ts";

/** For who has to look someone up elsewhere, such as on Discord. */
export const CopyName = <M>(
  h: Html.H<M>,
  options: {
    /** More than one can have come with the same name. */
    readonly key: string;
    readonly player: Someone;
  },
) => {
  const name = knownAs(options.player);
  return CopyButton(h, {
    key: `name ${options.key}`,
    props: { label: `Copy ${name}`, value: name },
  });
};
