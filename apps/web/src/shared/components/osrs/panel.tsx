import React from "react";

import { cn } from "~/shared/utils";

type PanelProps = Omit<React.ComponentProps<"section">, "title"> & {
  /** Shown on a stone plaque sitting on the top edge of the frame. */
  title?: React.ReactNode;
};

/** The framed stone window every in-game interface sits in. */
export function Panel({ title, className, children, ...props }: PanelProps) {
  return (
    <section
      className={cn("osrs-panel osrs-text relative", className)}
      {...props}
    >
      {title && (
        <div className="absolute inset-x-0 -top-5 z-30 flex justify-center">
          <h2 className="osrs-button flex h-[26px] items-center gap-x-2 px-2.5 font-bold text-osrs-orange">
            {title}
          </h2>
        </div>
      )}
      {children}
    </section>
  );
}
