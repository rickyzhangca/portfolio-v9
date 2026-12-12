import { motion, type MotionValue, type Transition } from "framer-motion";
import type { ComponentProps } from "react";
import type { getCoverLogoRect } from "@/cards/cover/cover-layout";
import { RenderCard } from "@/cards/render-card";
import type { FolderCardPreview } from "@/components/lighting/folder-renderer";
import { LAMP_DEPTH, LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { LampSprite } from "@/components/lighting/lamp-sprite";
import {
  FolderLighting,
  FolderSurfaceReadyContext,
} from "@/components/lighting/lit-folder";
import { KEEP_TRANSFORM_ON_MAIN_THREAD } from "@/lib/animation";
import { FOLDER_MASK_IMAGE } from "@/lib/folder-shape";
import { tw } from "@/lib/utils";
import type { CanvasStackItem } from "@/types/canvas";
import {
  COVER_PEEK_PERSPECTIVE_PX,
  COVER_PRESS,
  COVER_PRESS_SCALE,
  FOLDER_COVER_COLOR,
  FOLDER_OUTLINE,
} from "./card-group-constants";
import type { StackCoverWithSize } from "./card-group-cover";

type FolderLightingProps = ComponentProps<typeof FolderLighting>;

interface StackCoverFaceProps {
  cardCount: number;
  cardPreviews: FolderCardPreview[];
  coverAngle: MotionValue<number>;
  coverCaustic: string | undefined;
  coverHandlers: Pick<
    ComponentProps<typeof motion.div>,
    | "onKeyDown"
    | "onPointerCancel"
    | "onPointerDown"
    | "onPointerEnter"
    | "onPointerLeave"
    | "onPointerUp"
  >;
  coverLogoRect: ReturnType<typeof getCoverLogoRect>;
  coverMaterial: FolderLightingProps["material"] | undefined;
  coverOpenDeg: number;
  coverOpenTransition: Transition;
  coverOptics: FolderLightingProps["optics"];
  coverWithSize: StackCoverWithSize;
  hasOptics: boolean;
  isDragged: boolean;
  isExpanded: boolean;
  isPanelPressed: boolean;
  isPeeking: boolean;
  isTransmissiveLitReady: boolean;
  onMeasure: (id: string, height: number) => void;
  onReadyChange: FolderLightingProps["onReadyChange"];
  stack: CanvasStackItem;
}

export function StackCoverFace({
  cardCount,
  cardPreviews,
  coverAngle,
  coverCaustic,
  coverHandlers,
  coverLogoRect,
  coverMaterial,
  coverOpenDeg,
  coverOpenTransition,
  coverOptics,
  coverWithSize,
  hasOptics,
  isDragged,
  isExpanded,
  isPanelPressed,
  isPeeking,
  isTransmissiveLitReady,
  onMeasure,
  onReadyChange,
  stack,
}: StackCoverFaceProps) {
  return (
    <motion.div
      animate={{
        opacity: 1,
        rotate: 0,
        scale: 1,
        x: 0,
        y: 0,
      }}
      aria-expanded={isExpanded}
      aria-label={
        stack.cover.kind === "folder-cover"
          ? `Toggle ${stack.cover.content.label} folder`
          : `Toggle ${stack.cover.content.company}`
      }
      className="absolute top-0 left-0 drop-shadow-[0_8px_16px_rgba(0,0,0,0.16)] transition-[filter] will-change-transform hover:drop-shadow-[0_12px_20px_rgba(0,0,0,0.32)]"
      data-lamp-caustic={coverCaustic}
      data-lamp-depth={LAMP_DEPTH.folder}
      data-lamp-glass={
        coverWithSize.kind === "cover" &&
        coverWithSize.content.board.material === "glass"
          ? ""
          : undefined
      }
      data-lamp-shadow={isDragged ? LAMP_LIFT.dragged : LAMP_LIFT.card}
      data-lamp-shape="folder"
      // The scene's entrance moves the whole item; see canvas-item.
      initial={false}
      key={coverWithSize.id}
      {...coverHandlers}
      role="button"
      style={{
        pointerEvents: "auto",
        zIndex: (stack.cover ? 2 : 0) + cardCount,
      }}
      tabIndex={0}
    >
      <LampSprite outline={FOLDER_OUTLINE} />
      {/* Pressed while open, only the cover and back panel give; the
        papers already lie on the desk. An inner layer, because
        Motion's whileTap would take over Enter, which toggles the
        folder. */}
      <motion.div
        animate={{ scale: isPanelPressed ? COVER_PRESS_SCALE : 1 }}
        className="relative"
        initial={false}
        transition={COVER_PRESS}
      >
        <motion.div
          animate={{ rotateY: coverOpenDeg }}
          className="relative"
          data-folder-open=""
          initial={false}
          // The folder shader reads this inline angle every frame;
          // a WAAPI transform would leave it flat until the end and
          // the frost, lift and light would jump as it settled.
          transformTemplate={KEEP_TRANSFORM_ON_MAIN_THREAD}
          style={{
            rotateY: coverAngle,
            transformOrigin: "0 50%",
            transformPerspective: COVER_PEEK_PERSPECTIVE_PX,
          }}
          transition={coverOpenTransition}
        >
          <FolderLighting
            boardBase={
              coverWithSize.kind === "cover"
                ? coverWithSize.content.board.base
                : FOLDER_COVER_COLOR
            }
            cardPreviews={cardPreviews}
            glows={
              coverWithSize.kind === "cover"
                ? coverWithSize.content.board.glows
                : undefined
            }
            isExpanded={isExpanded}
            isPeeking={isPeeking}
            logo={
              coverWithSize.kind === "cover"
                ? {
                    finish: coverWithSize.content.board.logoFinish,
                    rect: coverLogoRect,
                    src:
                      coverWithSize.content.litLogo ??
                      coverWithSize.content.logo,
                  }
                : undefined
            }
            material={coverMaterial ?? "cardstock"}
            onReadyChange={onReadyChange}
            optics={coverOptics}
            papers={isExpanded ? 0 : stack.stack.length}
            pattern={
              coverWithSize.kind === "cover"
                ? coverWithSize.content.board.pattern
                : undefined
            }
            tint={
              coverWithSize.kind === "cover"
                ? coverWithSize.content.board.accent
                : coverWithSize.content.optics?.tint
            }
          />
          <div
            className={tw("relative", hasOptics && "z-20")}
            style={{
              maskImage: FOLDER_MASK_IMAGE,
              maskPosition: "center",
              maskRepeat: "no-repeat",
              maskSize: `${coverWithSize.size.width}px ${coverWithSize.size.height ?? 0}px`,
              WebkitMaskImage: FOLDER_MASK_IMAGE,
              WebkitMaskPosition: "center",
              WebkitMaskRepeat: "no-repeat",
              WebkitMaskSize: `${coverWithSize.size.width}px ${coverWithSize.size.height ?? 0}px`,
            }}
          >
            <FolderSurfaceReadyContext.Provider value={isTransmissiveLitReady}>
              <RenderCard
                card={coverWithSize}
                className="shadow-none hover:shadow-none"
                onMeasure={
                  coverWithSize.kind === "folder-cover"
                    ? undefined
                    : (h) => onMeasure(coverWithSize.id, h)
                }
              />
            </FolderSurfaceReadyContext.Provider>
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
