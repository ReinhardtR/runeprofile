import { buttonClass } from "@runeprofile/ui/button";
import { popupClass } from "@runeprofile/ui/layers";

export const searchClass = `${popupClass} fixed top-24 left-1/2 flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 flex-col overflow-hidden`;

/** As high as the field that it is next to. */
export const closeClass = `${buttonClass({ variant: "ghost", size: "smallIcon" })} absolute top-2 right-2`;
