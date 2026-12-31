import type { Html } from "effect/ui/html";

import { WarningIcon } from "../components/icons.ts";

/** Shown while another account says it has this name now. */
export const NameContested = <M>(h: Html.H<M>, username: string) =>
  h.div.class("mx-auto w-full max-w-3xl px-4 pt-6").children(
    h.div
      .attr("role", "alert")
      .class(
        "relative grid w-full grid-cols-[calc(var(--spacing)*5)_1fr] items-start gap-x-3 gap-y-1 rounded-lg border border-border bg-card px-4.5 pb-6 pt-3.5 text-sm text-card-foreground shadow-xl",
      )
      .children(
        WarningIcon(h).class("size-5 translate-y-0.5 text-primary"),
        h.p
          .class(
            "col-start-2 min-h-4 text-base font-bold tracking-tight text-secondary-foreground",
          )
          .children("This may be the previous owner of this name"),
        h.p
          .class("col-start-2 text-sm leading-relaxed")
          .children(
            `Another account recently reported the name ${username}. If it's yours, keep the plugin on and the name moves over once we can confirm it. If you also own the account shown here, log into it with the plugin on to speed this up.`,
          ),
      ),
  );
