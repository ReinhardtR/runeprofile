import type { Html } from "effect/ui/html";

/** Others are drawn on it too, where one app needs them. */
export const outline = <M>(h: Html.H<M>) =>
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

export const PencilIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({
      d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
    }),
    h.path.attrs({ d: "m15 5 4 4" }),
  );

export const TrashIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "M3 6h18" }),
    h.path.attrs({ d: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" }),
    h.path.attrs({ d: "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" }),
    h.path.attrs({ d: "M10 11v6M14 11v6" }),
  );

export const RefreshIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" }),
    h.path.attrs({ d: "M21 3v5h-5" }),
    h.path.attrs({ d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" }),
    h.path.attrs({ d: "M8 16H3v5" }),
  );

export const ImageIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.rect.attrs({ width: "18", height: "18", x: "3", y: "3", rx: "2" }),
    h.circle.attrs({ cx: "9", cy: "9", r: "2" }),
    h.path.attrs({ d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" }),
  );

export const BanIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.circle.attrs({ cx: "12", cy: "12", r: "10" }),
    h.path.attrs({ d: "m4.9 4.9 14.2 14.2" }),
  );

export const CubeIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({
      d: "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z",
    }),
    h.path.attrs({ d: "m3.3 7 8.7 5 8.7-5" }),
    h.path.attrs({ d: "M12 22V12" }),
  );

export const InboxIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "M22 12h-6l-2 3h-4l-2-3H2" }),
    h.path.attrs({
      d: "M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z",
    }),
  );

export const UserIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" }),
    h.circle.attrs({ cx: "12", cy: "7", r: "4" }),
  );

export const CodeIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "m16 18 6-6-6-6" }),
    h.path.attrs({ d: "m8 6-6 6 6 6" }),
  );

export const ChevronsLeftIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "m11 17-5-5 5-5" }),
    h.path.attrs({ d: "m18 17-5-5 5-5" }),
  );

export const ChevronsRightIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "m6 17 5-5-5-5" }),
    h.path.attrs({ d: "m13 17 5-5-5-5" }),
  );

export const InfoIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.circle.attrs({ cx: "12", cy: "12", r: "10" }),
    h.path.attrs({ d: "M12 16v-4" }),
    h.path.attrs({ d: "M12 8h.01" }),
  );

export const AlertIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.circle.attrs({ cx: "12", cy: "12", r: "10" }),
    h.path.attrs({ d: "M12 8v4" }),
    h.path.attrs({ d: "M12 16h.01" }),
  );

export const CheckCircleIcon = <M>(h: Html.H<M>) =>
  outline(h).children(
    h.path.attrs({ d: "M21.801 10A10 10 0 1 1 17 3.335" }),
    h.path.attrs({ d: "m9 11 3 3L22 4" }),
  );
