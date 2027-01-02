import { Array, Order, Schema, pipe } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Combobox, Field } from "effect/ui/kit";

import { inputClass, labelClass } from "./input.ts";
import { optionClass, optionsClass } from "./options.ts";

/** The most that show at once. */
const MOST = 50;

export interface PickItem {
  /** What is saved. A number also finds the item. */
  readonly value: string;
  readonly label: string;
}

const Message = UiSchema.TaggedEnum({
  Opened: {},
  Closed: {},
  Typed: { query: Schema.String },
  Picked: { value: Schema.String },
});

const Events = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

const isNumber = (text: string) => /^\d+$/.test(text);

/** Nobody types the apostrophe of a quest. */
const plain = (text: string) => text.toLowerCase().replace(/['’.,:()]/g, "");

interface Fit {
  readonly fit: number;
  readonly item: PickItem;
}

/** The same word in a shorter name is closer. */
const byFit = Order.combine(
  Order.mapInput(Order.Number, ({ fit }: Fit) => fit),
  Order.mapInput(Order.Number, ({ item }: Fit) => item.label.length),
);

/** Finds items by a part of their name, or by their number. */
const finderOf = (items: ReadonlyArray<PickItem>) => {
  const known = items.map((item) => ({ item, name: plain(item.label) }));
  const values = new Map(items.map((item) => [item.value, item]));
  const hasNumbers = items.every(({ value }) => isNumber(value));

  const fitOf = (name: string, query: string) => {
    if (name.startsWith(query)) return 0;
    if (name.includes(` ${query}`)) return 1;
    if (name.includes(query)) return 2;
    return query.split(" ").every((word) => name.includes(word)) ? 3 : null;
  };

  /** Also one that is saved, but that we don't have. */
  const get = (value: string): PickItem =>
    values.get(value) ?? {
      value,
      label: isNumber(value) ? `Number ${value}` : value,
    };

  const find = (typed: string) => {
    const query = plain(typed.trim());
    if (query === "") return items.length > MOST ? [] : items;
    const isExact = hasNumbers && isNumber(query);
    const number = isExact ? `${Number(query)}` : null;
    return pipe(
      known,
      Array.flatMap(({ item, name }) => {
        const fit = item.value === number ? null : fitOf(name, query);
        return fit === null ? [] : [{ fit, item }];
      }),
      Array.sort(byFit),
      Array.map(({ item }) => item),
      (found) => (number === null ? found : [get(number), ...found]),
    );
  };

  return { find, get };
};

const Label = <M>(h: Html.H<M>, label: string, query: string) => {
  const start = label.toLowerCase().indexOf(query.toLowerCase());
  if (query === "" || start < 0) return h.span.children(label);
  const end = start + query.length;
  return h.span.children(
    label.slice(0, start),
    h.b.class("font-semibold").children(label.slice(start, end)),
    label.slice(end),
  );
};

/** A field that finds one of many by its name while someone types. */
export const pickField = (options: {
  readonly name: string;
  readonly items: ReadonlyArray<PickItem>;
  readonly iconOf?: (value: string) => string | undefined;
}) => {
  const { iconOf, items, name } = options;
  const { find, get } = finderOf(items);
  const placeholder = items.every(({ value }) => isNumber(value))
    ? "Type a name or a number"
    : "Type a name";

  const Icon = <M>(h: Html.H<M>, value: string) => {
    const src = iconOf?.(value);
    return (
      src !== undefined &&
      h.img
        .key("icon")
        .class("size-5 shrink-0 object-contain")
        .attrs({ src, alt: "", loading: "lazy" })
    );
  };

  return Html.component({
    name,
    props: Schema.Struct({
      label: Schema.String,
      /** Empty when nothing is picked. */
      value: Schema.String,
      error: Schema.optional(Schema.String),
    }),
    model: Schema.Struct({
      isOpen: Schema.Boolean,
      /** Null while the name of what is picked shows. */
      query: Schema.NullOr(Schema.String),
    }),
    message: Message,
    events: Events,
  }).make({
    init: () => ({ isOpen: false, query: null }),
    update: {
      Opened: ($) => $.evolve({ isOpen: true }),
      Closed: () => ({ isOpen: false, query: null }),
      Typed: ($, { query }) => {
        const typed = $.evolve({ query });
        return query === "" ? typed.emit(Events.Picked({ value: "" })) : typed;
      },
      Picked: ($, message) => $.emit(message),
    },
    view: (h, { isOpen, query }) => {
      const { error, label, value } = h.props;
      const picked = value === "" ? null : get(value);
      const typed = query ?? "";
      const found = isOpen ? find(typed) : [];
      const icon = query === null && picked !== null && Icon(h, picked.value);
      const text = query ?? picked?.label ?? "";
      return Field(h, {
        props: { invalid: error !== undefined },
        view: (field) =>
          Combobox(h, {
            props: {
              open: isOpen,
              // With the list closed, Escape is for the dialog around it. A
              // combobox that knows of something picked empties itself instead.
              value: isOpen ? (picked?.value ?? null) : null,
              inputValue: isOpen ? text : "",
              items: picked === null ? [] : [picked],
              filteredItems: found.slice(0, MOST),
              autoHighlight: true,
              sideOffset: 4,
            },
            onEmit: {
              RequestedOpen: () => Message.Opened(),
              RequestedClose: () => Message.Closed(),
              RequestedInputValue: ({ inputValue, reason }) =>
                reason === "input-change"
                  ? Message.Typed({ query: inputValue })
                  : undefined,
              Picked: ({ value }) =>
                typeof value === "string"
                  ? Message.Picked({ value })
                  : undefined,
              Highlighted: () => undefined,
              Settled: () => undefined,
            },
            view: (combobox) =>
              field.root(h.div.class("flex flex-col gap-1.5")).children(
                field.label(h.label.class(labelClass)).children(label),
                combobox
                  .inputGroup(h.div.class("relative"))
                  .children(
                    icon !== false &&
                      h.span
                        .class("absolute inset-y-0 left-3 flex items-center")
                        .children(icon),
                    combobox
                      .input(
                        field.control(
                          h.input
                            .class(inputClass, icon !== false && "pl-10")
                            .attrs({ placeholder, autocomplete: "off" }),
                        ),
                      )
                      .value(text),
                  ),
                field.error(h.p.class("text-xs text-danger"))?.children(error),
                combobox.positioner(h.div).children(
                  combobox.popup(h.div.class(optionsClass)).children(
                    combobox
                      .empty(h.div)
                      .children(
                        h.p
                          .class("px-2 py-1.5 text-muted-foreground")
                          .children(
                            typed.trim() === ""
                              ? placeholder
                              : "Nothing has that name",
                          ),
                      ),
                    combobox
                      .list(h.div)
                      .attr("aria-label", label)
                      .children(
                        combobox.items.map((item) =>
                          combobox
                            .item({
                              element: h.div.class(optionClass),
                              value: item.value,
                            })
                            .children(
                              Icon(h, item.value),
                              Label(h, item.label, typed.trim()),
                              " ",
                              isNumber(item.value) &&
                                h.span
                                  .key("number")
                                  .class(
                                    "ml-auto text-xs text-faint-foreground",
                                  )
                                  .children(item.value),
                            ),
                        ),
                      ),
                    combobox
                      .status(h.div)
                      .class("px-2 text-xs text-muted-foreground")
                      .children(
                        found.length > MOST &&
                          h.p
                            .class("py-1.5")
                            .children(
                              `The first ${MOST} of ${found.length}. Type more to see less.`,
                            ),
                      ),
                  ),
                ),
              ),
          }),
      });
    },
  });
};
