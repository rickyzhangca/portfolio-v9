import { render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import {
  GlassPopover,
  GlassPopoverContent,
} from "@/components/liquid-glass/glass-popover";
import { lightingModeAtom } from "@/context/atoms";
import { CanvasControlPanel } from "./canvas-control-panel";

/** The panel lives in the playground popover, which its close button needs. */
export const InPopover = ({ children }: { children: ReactNode }) => (
  <GlassPopover open>
    <GlassPopoverContent aria-label="Playground">
      {children}
    </GlassPopoverContent>
  </GlassPopover>
);

export const renderPanel = (mode: "lamp" | "nocturne") => {
  const store = createStore();
  store.set(lightingModeAtom, mode);
  render(
    <Provider store={store}>
      <InPopover>
        <CanvasControlPanel />
      </InPopover>
    </Provider>
  );
  return store;
};

export const RESET_NAME = /^Reset /u;

/** The visible tab's Reset; the hidden tab's sits inert beside it. */
export const resetButton = () =>
  screen
    .getAllByRole("button", { name: RESET_NAME })
    .find((button) => !button.closest("[inert]"));
