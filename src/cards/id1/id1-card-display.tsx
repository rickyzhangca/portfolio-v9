import type { Id1Control, Id1Notice } from "@/lib/id1";
import { tw } from "@/lib/utils";
import type { Id1ControlProps } from "./id1-card-controls";
import {
  FOCUS_RING,
  GLASS,
  GLASS_OVERLAY_STYLE,
  OLED_GRID_STYLE,
} from "./id1-card-styles";

interface Id1DisplayProps {
  active: Id1Control | null;
  email: string;
  isDomHidden: boolean;
  notice: Id1Notice | null;
  readout: string;
  readoutAnimClass: string | undefined;
  screenProps: Id1ControlProps;
}

export const renderId1Display = ({
  active,
  email,
  isDomHidden,
  notice,
  readout,
  readoutAnimClass,
  screenProps,
}: Id1DisplayProps) => (
  <>
    {/* The 2.5D curved obsidian OLED display window: clicking it copies too. */}
    <button
      aria-label={`Copy ${email}`}
      className={tw(
        "no-drag absolute flex cursor-pointer items-center justify-center overflow-hidden",
        FOCUS_RING
      )}
      data-id1-part="screen"
      style={{
        background: isDomHidden ? undefined : "#020305",
        borderRadius: GLASS.radius,
        height: GLASS.height,
        left: GLASS.x,
        top: GLASS.y,
        width: GLASS.width,
      }}
      type="button"
      {...screenProps}
    >
      {/* Recessed inner OLED active silicon die + unlit 1.5px dot-matrix grid (DOM fallback). */}
      {isDomHidden ? null : (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bg-[#07090d]"
          style={OLED_GRID_STYLE}
        />
      )}
      {/* Faint offset internal glass ghost reflection underneath the primary pixels. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center pt-[1px] font-['Matrix_Sans_Raster',SFMono-Regular,Menlo,Consolas,monospace] text-[13px] leading-none tracking-[0.02em] whitespace-nowrap text-[#bfeaff] antialiased opacity-12"
        style={{
          filter: "blur(0.45px)",
          transform: "translate(0.75px, 0.85px)",
        }}
      >
        <span className={tw("block", readoutAnimClass)} key={readout}>
          {readout}
        </span>
      </span>
      {/* Primary crisp OLED pixel readout, hardware-refreshed on every change. */}
      <span
        aria-hidden="true"
        className={tw(
          "pointer-events-none absolute inset-0 flex items-center justify-center pt-[1px] font-['Matrix_Sans_Raster',SFMono-Regular,Menlo,Consolas,monospace] text-[13px] leading-none tracking-[0.02em] whitespace-nowrap antialiased",
          active === "screen" || notice === "copied"
            ? "text-white [text-shadow:0_0_2px_rgba(235,248,255,0.34)]"
            : "text-[#F4F7FB] [text-shadow:0_0_1.5px_rgba(230,245,255,0.18)]"
        )}
        data-id1-readout
      >
        <span className={tw("block", readoutAnimClass)} key={readout}>
          {readout}
        </span>
      </span>
      {/* Top 2.5D cover-glass reflection & meniscus rim glint layered OVER the pixels. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          ...GLASS_OVERLAY_STYLE,
          borderRadius: GLASS.radius,
        }}
      />
    </button>
  </>
);
