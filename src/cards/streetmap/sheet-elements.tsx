import { createRef, type RefObject } from "react";
import { FOLD_PARAMS, PANEL_HEIGHT, PANEL_WIDTH } from "@/lib/map-fold";
import {
  BACK_SHADE_STYLE,
  COVER_BACK_SHADE_STYLE,
  FRONT_SHADE_STYLE,
  PANELS,
} from "./sheet-config";

export const createSheetPanelRefs = () =>
  PANELS.map(() => ({
    back: createRef<HTMLCanvasElement>(),
    backShade: createRef<HTMLDivElement>(),
    front: createRef<HTMLCanvasElement>(),
    frontShade: createRef<HTMLDivElement>(),
    panel: createRef<HTMLDivElement>(),
  }));

interface SheetElementsProps {
  panelRefs: ReturnType<typeof createSheetPanelRefs>;
  shadowRef: RefObject<HTMLCanvasElement | null>;
  sheetRef: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
}

export const SheetElements = ({
  panelRefs,
  shadowRef,
  sheetRef,
  stageRef,
}: SheetElementsProps) => (
  <div
    className="pointer-events-none absolute inset-0"
    ref={stageRef}
    style={{
      perspective: `${FOLD_PARAMS.perspective}px`,
      perspectiveOrigin: "50% 50%",
      visibility: "hidden",
    }}
  >
    <div className="absolute top-1/2 left-1/2 h-0 w-0 [transform-style:preserve-3d]">
      <canvas aria-hidden className="absolute" ref={shadowRef} />
      <div
        aria-label="Tiny Toronto street map. Drag to explore; pinch, Command-scroll or double-click to zoom."
        className="no-drag pointer-events-auto absolute top-0 left-0 h-0 w-0 cursor-grab touch-none [transform-style:preserve-3d]"
        ref={sheetRef}
        role="application"
      >
        {PANELS.map(({ column, row }, i) => (
          <div
            className="absolute top-0 left-0 origin-top-left [transform-style:preserve-3d]"
            key={`${column}-${row}`}
            ref={panelRefs[i].panel}
            style={{ height: PANEL_HEIGHT, width: PANEL_WIDTH }}
          >
            {/*
             * Keep canvas and shade as siblings: wrapping them in one face
             * makes Chrome rasterize it at a lower resolution during folds.
             */}
            <div className="absolute inset-0 [backface-visibility:hidden]">
              <canvas
                className="absolute top-0 left-0"
                ref={panelRefs[i].front}
              />
            </div>
            <div
              className="absolute [backface-visibility:hidden]"
              ref={panelRefs[i].frontShade}
              style={FRONT_SHADE_STYLE}
            />
            <div className="absolute inset-0 [transform:rotateY(180deg)] [backface-visibility:hidden]">
              <canvas
                className="absolute top-0 left-0"
                ref={panelRefs[i].back}
              />
            </div>
            <div
              className="absolute [transform:rotateY(180deg)] [backface-visibility:hidden]"
              ref={panelRefs[i].backShade}
              style={i === 0 ? COVER_BACK_SHADE_STYLE : BACK_SHADE_STYLE}
            />
          </div>
        ))}
      </div>
    </div>
  </div>
);
