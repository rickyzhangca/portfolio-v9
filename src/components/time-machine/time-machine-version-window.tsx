import { frame } from "framer-motion";
import { type FocusEvent, useCallback, useEffect, useRef } from "react";
import { formatVersionDate, type Size } from "@/lib/time-machine";
import { type PortfolioVersion } from "./versions";
import { WindowLight } from "./time-machine-window-light";

export interface VersionWindowProps {
  hasFrame: boolean;
  /** Position on the timeline; the present is 0. */
  index: number;
  /** Its page has loaded and its window has been opened. */
  isFrameShown: boolean;
  /** Open in front: its live page takes input. */
  isOpen: boolean;
  /** Clickable as a timeline window. */
  isSelectable: boolean;
  onBlur: () => void;
  onFocus: (index: number, event: FocusEvent<HTMLButtonElement>) => void;
  onFrameLoad: (id: string) => void;
  onImageLoad: () => void;
  onOpen: (index: number, version: PortfolioVersion) => void;
  registerButton: (index: number, element: HTMLButtonElement | null) => void;
  registerImage: (index: number, element: HTMLImageElement | null) => void;
  registerRim: (index: number, element: SVGSVGElement | null) => void;
  registerVeil: (index: number, element: HTMLDivElement | null) => void;
  registerWindow: (index: number, element: HTMLDivElement | null) => void;
  /** The window's world size; the camera scales it. */
  size: Size;
  version: PortfolioVersion;
}

/**
 * An earlier version: its screenshot until its window has been opened and
 * its live page has loaded, then the page itself, over the screenshot. On
 * the timeline a button covers the page, so it takes no input until the
 * window opens. The stage writes its transform and
 * clip every frame.
 */
export const VersionWindow = ({
  hasFrame,
  index,
  isFrameShown,
  isOpen,
  isSelectable,
  onBlur,
  onFocus,
  onFrameLoad,
  onImageLoad,
  onOpen,
  registerButton,
  registerImage,
  registerRim,
  registerVeil,
  registerWindow,
  size,
  version,
}: VersionWindowProps) => {
  const { id } = version;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const handleOpen = useCallback(
    () => onOpen(index, version),
    [index, onOpen, version]
  );
  const handleFocus = useCallback(
    (event: FocusEvent<HTMLButtonElement>) => {
      onFocus(index, event);
    },
    [index, onFocus]
  );
  const handleButton = useCallback(
    (element: HTMLButtonElement | null) => registerButton(index, element),
    [registerButton, index]
  );
  const handleImage = useCallback(
    (element: HTMLImageElement | null) => {
      imageRef.current = element;
      registerImage(index, element);
    },
    [registerImage, index]
  );
  const handleWindow = useCallback(
    (element: HTMLDivElement | null) => registerWindow(index, element),
    [registerWindow, index]
  );
  const handleVeil = useCallback(
    (element: HTMLDivElement | null) => registerVeil(index, element),
    [registerVeil, index]
  );
  const handleRim = useCallback(
    (element: SVGSVGElement | null) => registerRim(index, element),
    [registerRim, index]
  );

  useEffect(() => {
    const image = imageRef.current;
    if (!image) {
      return;
    }
    image.addEventListener("load", onImageLoad);
    return () => image.removeEventListener("load", onImageLoad);
  }, [onImageLoad]);

  useEffect(() => {
    const element = frameRef.current;
    if (!(element && hasFrame)) {
      return;
    }
    const handleLoad = () => onFrameLoad(id);
    element.addEventListener("load", handleLoad);
    return () => element.removeEventListener("load", handleLoad);
  }, [hasFrame, id, onFrameLoad]);

  return (
    <div
      className="fixed top-0 left-0 z-[2] origin-top-left bg-white will-change-transform"
      data-time-machine-window={id}
      ref={handleWindow}
      style={{ height: size.height, width: size.width }}
    >
      {/* Always under the page. Every version paints an opaque page, but a
          cross-origin frame can go a while without presenting one (seen
          after stepping onto a window that had sat off screen): the frame
          has no background of its own, so the screenshot shows there
          instead of a white window. */}
      <img
        alt=""
        className="pointer-events-none absolute inset-0 size-full object-cover object-[0_0] select-none"
        decoding="async"
        draggable={false}
        height={size.height}
        ref={handleImage}
        src={version.screenshot}
        width={size.width}
      />
      {hasFrame ? (
        <iframe
          className="absolute inset-0 size-full border-0 bg-transparent"
          inert={!isOpen}
          ref={frameRef}
          referrerPolicy="strict-origin-when-cross-origin"
          // No top navigation: an old page cannot replace this one.
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
          src={version.url}
          style={{
            opacity: isFrameShown ? 1 : 0,
            transition: "opacity 200ms ease",
          }}
          title={version.title}
        />
      ) : null}
      <WindowLight
        registerRim={handleRim}
        registerVeil={handleVeil}
        viewBox={`0 0 ${size.width} ${size.height}`}
      />
      {isOpen ? null : (
        <button
          aria-label={`Open the portfolio from ${formatVersionDate(version.date)}`}
          className="absolute inset-0 cursor-pointer focus-visible:outline-none"
          inert={!isSelectable}
          onBlur={onBlur}
          onClick={handleOpen}
          onFocus={handleFocus}
          ref={handleButton}
          type="button"
        />
      )}
    </div>
  );
};
