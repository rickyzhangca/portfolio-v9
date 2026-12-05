import { getResponsiveImageSources } from "@/cards/responsive-image";
import {
  FOLDER_CORNER_RADIUS,
  FOLDER_FRONT_WIDTH,
  FOLDER_SHAPE_SIZE,
} from "@/lib/folder-shape";

interface FolderBackProps {
  color?: string;
  hasOptics?: boolean;
  image?: string;
  size: { height: number; width: number };
  tabY?: number;
  tint?: string;
}

const rgbMix = (
  r: number,
  g: number,
  b: number,
  r2: number,
  g2: number,
  b2: number,
  t: number,
  a: number
) =>
  `rgba(${Math.round(r + (r2 - r) * t)}, ${Math.round(g + (g2 - g) * t)}, ${Math.round(b + (b2 - b) * t)}, ${a})`;

/**
 * Real physical rear assembly behind every folder's live cards and frosted
 * cover: translucent back sheet, pastel right-side divider tab, and two
 * crooked `#eef3f8` archival backing sheets peeking past `235 × 340`.
 */
export const FolderBack = ({
  color,
  hasOptics = false,
  image,
  size,
  tabY = 64,
  tint,
}: FolderBackProps) => {
  const sx = size.width / FOLDER_SHAPE_SIZE.width;
  const sy = size.height / FOLDER_SHAPE_SIZE.height;

  if (!hasOptics) {
    const sources = image ? getResponsiveImageSources(image) : null;
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0"
        style={{ height: size.height, width: size.width }}
      >
        <div
          className="h-full w-full overflow-hidden brightness-[0.62] saturate-[0.85] dark:brightness-[0.36] dark:saturate-[0.82]"
          style={{
            backgroundColor: color,
            borderRadius: FOLDER_CORNER_RADIUS * sx,
          }}
        >
          {sources ? (
            <img
              alt=""
              className="h-full w-full object-cover"
              height={size.height}
              src={sources.src}
              srcSet={sources.srcSet}
              width={size.width}
            />
          ) : null}
        </div>
      </div>
    );
  }

  const hex = tint?.length === 7 ? tint : "#60767e";
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  const lr = 2.5 * sx;
  const rr = 4.5 * sx;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 overflow-visible"
      data-folder-back=""
      style={{ height: size.height, width: size.width }}
    >
      <div
        className="absolute"
        style={{
          backgroundColor: `rgba(${r}, ${g}, ${b}, 0.28)`,
          borderRadius: `${lr}px ${rr}px ${rr}px ${lr}px`,
          height: FOLDER_SHAPE_SIZE.height * sy,
          left: 1.5 * sx,
          top: 1.5 * sy,
          width: FOLDER_FRONT_WIDTH * sx,
        }}
      />
      <div
        className="absolute dark:brightness-[0.82]"
        data-folder-tab=""
        style={{
          background: `linear-gradient(135deg, ${rgbMix(r, g, b, 201, 222, 222, 0.34, 0.9)}, ${rgbMix(r, g, b, 220, 235, 235, 0.5, 0.93)})`,
          border: `1px solid ${rgbMix(r, g, b, 255, 255, 255, 0.75, 0.5)}`,
          borderRadius: `${2 * sx}px ${6 * sx}px ${6 * sx}px ${2 * sx}px`,
          boxShadow: "0 1px 3px rgba(0,0,0,0.18)",
          height: 108 * sy,
          left: 223 * sx,
          top: tabY * sy,
          width: 22 * sx,
        }}
      />
      <div
        className="absolute dark:brightness-[0.84]"
        data-folder-sheet="a"
        style={{
          background:
            "linear-gradient(180deg, #eef3f8 0%, #dce6ef 38%, #cbd8e4 100%)",
          borderRadius: 1.5 * sx,
          boxShadow: "0 1px 2.5px rgba(0,0,0,0.28)",
          height: 344 * sy,
          left: 24 * sx,
          top: -6 * sy,
          transform: "rotate(-2.5deg)",
          width: 204 * sx,
        }}
      />
      <div
        className="absolute dark:brightness-[0.84]"
        data-folder-sheet="b"
        style={{
          background:
            "linear-gradient(90deg, #cfdbe7 0%, #eef3f8 48%, #d7e2ec 100%)",
          borderRadius: 1.5 * sx,
          boxShadow: "0 1px 2.5px rgba(0,0,0,0.28)",
          height: 339 * sy,
          left: 25 * sx,
          top: 6 * sy,
          transform: "rotate(1.4deg)",
          width: 212 * sx,
        }}
      />
    </div>
  );
};
