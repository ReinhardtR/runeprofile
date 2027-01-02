import type { Html } from "effect/ui/html";
import { Field, Input } from "effect/ui/kit";

import { inputClass, labelClass } from "./input.ts";

export const TextField = <M>(
  h: Html.H<M>,
  options: {
    readonly key: string;
    readonly label: string;
    readonly value: string;
    readonly type?: "date" | "datetime-local" | "number" | "text" | "time";
    readonly error?: string | undefined;
    readonly onUpdate: (value: string) => M;
  },
) =>
  Field(h, {
    key: options.key,
    props: { invalid: options.error !== undefined },
    view: (field) =>
      field.root(h.div.class("flex flex-col gap-1.5")).children(
        field.label(h.label.class(labelClass)).children(options.label),
        Input(h, {
          element: field.control(
            h.input.class(inputClass).attrs({
              type: options.type ?? "text",
              step: options.type === "time" ? "1" : undefined,
              autocomplete: "off",
            }),
          ),
          props: { value: options.value },
          onUpdate: ({ value }) => options.onUpdate(value),
        }),
        field.error(h.p.class("text-xs text-danger"))?.children(options.error),
      ),
  });
