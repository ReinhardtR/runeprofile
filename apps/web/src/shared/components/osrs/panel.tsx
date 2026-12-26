import React from "react";

import { cn } from "~/shared/utils";

import { PanelFrame, usePanelTheme } from "./panel-theme";

type PanelProps = Omit<React.ComponentProps<"section">, "title" | "ref"> & {
  /** Centered on the top edge of the frame. */
  title?: React.ReactNode;
};

/** The framed stone window every in-game interface sits in. */
export function Panel({ title, className, children, ...props }: PanelProps) {
  const theme = usePanelTheme();
  return (
    <section
      data-panel-theme={theme}
      className={cn(
        "osrs-panel relative h-[353px] w-[260px] max-w-full p-2 shadow-md solid-text-shadow",
        className,
      )}
      {...props}
    >
      {theme && <PanelFrame theme={theme} />}
      {title && (
        <h2 className="pointer-events-none absolute inset-x-0 -top-4 z-30 text-center text-lg font-bold text-osrs-orange">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

/** An icon centered on a panel's top edge, with a count to the right of it. */
export function PanelCount({
  icon,
  className,
  children,
}: {
  icon: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span className="relative inline-block">
      <img
        src={icon}
        alt=""
        className="size-7 object-contain drop-shadow-solid"
      />
      <span
        className={cn(
          "absolute left-full top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap",
          className,
        )}
      >
        {children}
      </span>
    </span>
  );
}
