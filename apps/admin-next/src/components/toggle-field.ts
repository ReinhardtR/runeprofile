import type { Html } from "effect/ui/html";
import { Switch } from "effect/ui/kit";

export const ToggleField = <M>(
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
        .class("flex items-start gap-3")
        .children(
          parts
            .root(h.button.class("switch"))
            .children(parts.thumb(h.span.class("switch-thumb"))),
          h.span(
            options.label,
            options.hint !== undefined &&
              h.span.class("hint block").children(options.hint),
          ),
        ),
  });
