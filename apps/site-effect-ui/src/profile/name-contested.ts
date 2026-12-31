import type { Html } from "effect/ui/html";

import { Alert } from "../components/alert.ts";
import { WarningIcon } from "../components/icons.ts";

/** Shown while another account says it has this name now. */
export const NameContested = <M>(h: Html.H<M>, username: string) =>
  h.div.class("mx-auto w-full max-w-3xl px-4 pt-6").children(
    Alert(h, {
      variant: "info",
      icon: WarningIcon,
      title: "This may be the previous owner of this name",
      text: `Another account recently reported the name ${username}. If it's yours, keep the plugin on and the name moves over once we can confirm it. If you also own the account shown here, log into it with the plugin on to speed this up.`,
    }),
  );
