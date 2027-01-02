import type { Html } from "effect/ui/html";

import type { AccountId } from "@runeprofile/domain/account";
import { CopyButton } from "@runeprofile/ui/copy-button";

/** Only ever as text: never put one in an address or a log. */
export const AccountIdText = <M>(
  h: Html.H<M>,
  options: {
    /** Someone can be there twice: banned and refused. */
    readonly key: string;
    readonly id: AccountId;
    readonly of: string;
  },
) => {
  const { id, key, of } = options;
  return h.span
    .class("inline-flex max-w-full min-w-0 items-center gap-1")
    .children(
      h.code.class("truncate text-xs").attr("title", id).children(id),
      CopyButton(h, {
        key: `id ${key}`,
        props: { label: `Copy the ID of ${of}`, value: id },
      }),
    );
};
