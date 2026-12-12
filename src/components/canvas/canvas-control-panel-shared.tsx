import type { ReactNode } from "react";
import { tw } from "@/lib/utils";

/** Each group of the Render panel, without the browser's fieldset frame. */
export const FIELDSET = "m-0 min-w-0 border-0 p-0";

/** A small heading over each group of the Render panel. */
export const SECTION_LABEL = "mb-2.5 px-1 text-[13px] font-medium opacity-50";

interface TabPanelProps {
  children: ReactNode;
  className?: string;
  isActive: boolean;
}

/**
 * Every tab's panel shares one grid cell, the hidden ones invisible and
 * inert, so the popover keeps the tallest panel's height on every tab.
 */
export const TabPanel = ({ children, isActive, className }: TabPanelProps) => (
  <div
    aria-hidden={isActive ? undefined : true}
    className={tw(
      "col-start-1 row-start-1 flex flex-col gap-3 [&>:last-child]:mt-auto",
      !isActive && "invisible",
      className
    )}
    inert={!isActive}
  >
    {children}
  </div>
);
