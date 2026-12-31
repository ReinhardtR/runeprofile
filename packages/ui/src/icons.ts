import type { Html } from "effect/ui/html";

const outline = <M>(h: Html.H<M>) =>
  h.svg.class("lucide").attrs({
    viewBox: "0 0 24 24",
    width: "24",
    height: "24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "2",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  });

export const CheckIcon = <M>(h: Html.H<M>) =>
  outline(h).children(h.path.attrs({ d: "M20 6 9 17l-5-5" }));

export const ChevronDownIcon = <M>(h: Html.H<M>) =>
  outline(h).children(h.path.attrs({ d: "m6 9 6 6 6-6" }));

export const LoaderIcon = <M>(h: Html.H<M>) =>
  outline(h).children(h.path.attrs({ d: "M21 12a9 9 0 1 1-6.219-8.56" }));

export const SearchIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.circle.attrs({ cx: "11", cy: "11", r: "8" }),
    h.path.attrs({ d: "m21 21-4.3-4.3" }),
  );

export const WarningIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({
      d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
    }),
    h.path.attrs({ d: "M12 9v4" }),
    h.path.attrs({ d: "M12 17h.01" }),
  );

export const CloseIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "M18 6 6 18" }),
    h.path.attrs({ d: "m6 6 12 12" }),
  );

export const ChevronLeftIcon = <M>(h: Html.H<M>) =>
  outline(h).children(h.path.attrs({ d: "m15 18-6-6 6-6" }));

export const ChevronRightIcon = <M>(h: Html.H<M>) =>
  outline(h).children(h.path.attrs({ d: "m9 18 6-6-6-6" }));

export const GlobeIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.circle.attrs({ cx: "12", cy: "12", r: "10" }),
    h.path.attrs({ d: "M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" }),
    h.path.attrs({ d: "M2 12h20" }),
  );

export const CopyIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.rect.attrs({ width: "14", height: "14", x: "8", y: "8", rx: "2" }),
    h.path.attrs({
      d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",
    }),
  );

export const ExternalIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "M15 3h6v6" }),
    h.path.attrs({ d: "M10 14 21 3" }),
    h.path.attrs({
      d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
    }),
  );

export const MoreIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.circle.attrs({ cx: "5", cy: "12", r: "1" }),
    h.circle.attrs({ cx: "12", cy: "12", r: "1" }),
    h.circle.attrs({ cx: "19", cy: "12", r: "1" }),
  );

export const PlusIcon = <M>(h: Html.H<M>) =>
  outline(h).children(h.path.attrs({ d: "M5 12h14M12 5v14" }));

export const ShieldIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({
      d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
    }),
  );

export const UsersIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }),
    h.circle.attrs({ cx: "9", cy: "7", r: "4" }),
    h.path.attrs({ d: "M22 21v-2a4 4 0 0 0-3-3.87" }),
    h.path.attrs({ d: "M16 3.13a4 4 0 0 1 0 7.75" }),
  );
