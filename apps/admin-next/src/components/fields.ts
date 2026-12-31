import type { Html } from "effect/ui/html";
import { Field, Input } from "effect/ui/kit";

export const TextField = <M>(
  h: Html.H<M>,
  options: {
    readonly key: string;
    readonly label: string;
    readonly value: string;
    readonly type?: "date" | "number" | "text" | "time";
    readonly error?: string | undefined;
    readonly onUpdate: (value: string) => M;
  },
) =>
  Field(h, {
    key: options.key,
    props: { invalid: options.error !== undefined },
    view: (field) =>
      field.root(h.div.class("field")).children(
        field.label(h.label).children(options.label),
        Input(h, {
          element: field.control(
            h.input.class("input").attrs({
              type: options.type ?? "text",
              step: options.type === "time" ? "1" : undefined,
              autocomplete: "off",
            }),
          ),
          props: { value: options.value },
          onUpdate: ({ value }) => options.onUpdate(value),
        }),
        field.error(h.p.class("error"))?.children(options.error),
      ),
  });
