import { useState } from "react";
import { getCanvasLayout } from "@/lib/canvas-layout";
import { createCompactScene } from "@/scenes/compact-scene";
import { createHomeItems } from "@/scenes/home-items";
import { App } from "./app";

export const CompactApp = ({ viewportWidth }: { viewportWidth: number }) => {
  // The scene and its layout rules use the same width for the whole session.
  const [{ items, layout }] = useState(() => ({
    items: createCompactScene(createHomeItems(), viewportWidth),
    layout: getCanvasLayout(viewportWidth),
  }));
  return <App initialItems={items} layout={layout} />;
};
