export interface WindowLightProps {
  registerRim: (element: SVGSVGElement | null) => void;
  registerVeil: (element: HTMLDivElement | null) => void;
  /** The rim's units: the window's world px, or the present's screen px. */
  viewBox?: string;
}

/**
 * A window's veil and rim of light, inside its clip. The stage fades the
 * veil out and the rim in as the window lifts; the rim's path is the
 * window's own squircle, stroked twice as wide as it shows, since the clip
 * takes its outer half.
 */
export const WindowLight = ({
  registerRim,
  registerVeil,
  viewBox,
}: WindowLightProps) => (
  <>
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 bg-black opacity-0"
      data-time-machine-veil=""
      ref={registerVeil}
    />
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-0 size-full opacity-0"
      preserveAspectRatio="none"
      ref={registerRim}
      viewBox={viewBox}
    >
      <path fill="none" stroke="white" />
    </svg>
  </>
);
