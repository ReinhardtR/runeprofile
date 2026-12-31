import type { Html } from "effect/ui/html";
import { Switch } from "effect/ui/kit";

export const SwitchField = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly hint?: string;
    readonly isOn: boolean;
    readonly isDisabled?: boolean;
    readonly onToggle: (isOn: boolean) => M;
  },
) =>
  Switch(h, {
    props: { checked: options.isOn, disabled: options.isDisabled },
    onToggle: ({ checked }) => options.onToggle(checked),
    view: (parts) =>
      h.label
        .class("flex items-start gap-2.5")
        .children(
          parts
            .root(
              h.button.class(
                "h-5 w-9 shrink-0 rounded-full bg-border-strong p-0.5 transition-colors disabled:opacity-50 data-checked:bg-mark",
              ),
            )
            .children(
              parts.thumb(
                h.span.class(
                  "block size-4 rounded-full bg-foreground transition-transform data-checked:translate-x-4 data-checked:bg-mark-foreground",
                ),
              ),
            ),
          h.span(
            options.label,
            options.hint !== undefined &&
              h.span
                .class("block text-muted-foreground")
                .children(options.hint),
          ),
        ),
  });
