/**
 * Where SV-1, its slides and their glassine envelopes sit: heaped beside and
 * over the viewer on the desk, and in the lifted viewer (SV-1 on the right, the
 * envelopes in a loose column on the left, the inserted slide inside).
 * Pure: everything is in px, the desk poses local to SV-1's top left and the
 * viewer poses in viewport px.
 */
import {
  ENVELOPE_SIZE,
  SLIDE_SIZE,
  SV1_SCREEN,
  SV1_SIZE,
  SV1_SLOT,
} from "@/lib/sv1";

/** A centre, a rotation in degrees (clockwise) and a scale. */
export interface Pose {
  readonly rotate: number;
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Where each envelope lies on the desk, index 0 on top: SV-1 is only a little
 * taller than a slide, so the heap spills off its left side and over the
 * glass, leaving the controls clear. Centres local to SV-1's top left;
 * envelopes open upwards on the desk.
 */
const DESK_PILE: readonly (readonly [x: number, y: number, rotate: number])[] =
  [
    [22, 60, -6],
    [-26, 46, 9],
    [60, 42, -13],
    [-50, 84, -17],
    [10, 22, 4],
    [72, 86, 11],
    [-58, 30, -8],
    [34, 100, -3],
    [-12, 94, 15],
  ];

export const getDeskEnvelopePose = (index: number): Pose => {
  const [x, y, rotate] = DESK_PILE[index % DESK_PILE.length] ??
    DESK_PILE[0] ?? [0, 0, 0];
  // Past the ninth, the heap repeats a little further down and right.
  const round = Math.floor(index / DESK_PILE.length);
  return { rotate, scale: 1, x: x + round * 7, y: y + round * 5 };
};

/** Half the extent of a turned rectangle along x and y. */
const turnedHalfExtent = (width: number, height: number, degrees: number) => {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return {
    x: (width * cos + height * sin) / 2,
    y: (width * sin + height * cos) / 2,
  };
};

const DESK_FRAME_MARGIN = 4;

/**
 * The desk card's frame: SV-1 and the heap of `count` envelopes round it,
 * with SV-1's top left inside it at `device`.
 */
export const getDeskFrame = (count: number) => {
  let minX = 0;
  let minY = 0;
  let maxX: number = SV1_SIZE.width;
  let maxY: number = SV1_SIZE.height;
  for (let index = 0; index < count; index += 1) {
    const pose = getDeskEnvelopePose(index);
    const half = turnedHalfExtent(
      ENVELOPE_SIZE.width,
      ENVELOPE_SIZE.height,
      pose.rotate
    );
    minX = Math.min(minX, pose.x - half.x);
    minY = Math.min(minY, pose.y - half.y);
    maxX = Math.max(maxX, pose.x + half.x);
    maxY = Math.max(maxY, pose.y + half.y);
  }
  const device = {
    x: Math.ceil(DESK_FRAME_MARGIN - minX),
    y: Math.ceil(DESK_FRAME_MARGIN - minY),
  };
  return {
    device,
    height: Math.ceil(device.y + maxY + DESK_FRAME_MARGIN),
    width: Math.ceil(device.x + maxX + DESK_FRAME_MARGIN),
  };
};

/**
 * Where a slide sits in its envelope, from the envelope's centre in the
 * envelope's own (unrotated) frame: centred across, resting on the bottom
 * fold, so the top of the mount shows in the thumb cut.
 */
export const SLIDE_IN_ENVELOPE = {
  x: 0,
  y: ENVELOPE_SIZE.height / 2 - 3.5 - SLIDE_SIZE / 2,
} as const;

/** Rotates a local offset by an envelope's rotation, in degrees. */
export const rotateOffset = (x: number, y: number, degrees: number) => {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
};

/**
 * A slide's pose inside an envelope at `envelope`. The mount turns with the
 * envelope less a quarter turn on the viewer's column (envelopes lie on their
 * side there, opening towards SV-1), so its window stays landscape.
 */
export const getSlideInEnvelopePose = (
  envelope: Pose,
  quarterTurn: boolean
): Pose => {
  const offset = rotateOffset(
    SLIDE_IN_ENVELOPE.x * envelope.scale,
    SLIDE_IN_ENVELOPE.y * envelope.scale,
    envelope.rotate
  );
  return {
    rotate: envelope.rotate - (quarterTurn ? 90 : 0),
    scale: envelope.scale,
    x: envelope.x + offset.x,
    y: envelope.y + offset.y,
  };
};

/** The lifted viewer's layout in viewport px. */
export interface ViewerLayout {
  /** SV-1's top left and its scale from desk px. */
  readonly device: {
    readonly x: number;
    readonly y: number;
    readonly scale: number;
  };
  /** The column's centre line. */
  readonly queueX: number;
  /** The height the slot faces: the display's middle. */
  readonly slotY: number;
  /** One envelope to the next down the column. */
  readonly stride: number;
  readonly viewport: { readonly height: number; readonly width: number };
}

const DEVICE_SHARE = 0.5;
const MIN_SCALE = 2;
const MAX_SCALE = 4;
const RIGHT_MARGIN = 56;
/** Room kept under SV-1 for the glass card. */
const CARD_ROOM = 196;

export const getViewerLayout = (
  width: number,
  height: number
): ViewerLayout => {
  const scale = Math.min(
    MAX_SCALE,
    Math.max(
      MIN_SCALE,
      Math.min(
        (width * DEVICE_SHARE) / SV1_SIZE.width,
        (height - CARD_ROOM - 72) / SV1_SIZE.height
      )
    )
  );
  const deviceWidth = SV1_SIZE.width * scale;
  const deviceHeight = SV1_SIZE.height * scale;
  const x = Math.min(width * 0.38, width - RIGHT_MARGIN - deviceWidth);
  const y = Math.max(32, (height - CARD_ROOM - deviceHeight) / 2 + 24);
  const slotY = y + (SV1_SCREEN.y + SV1_SCREEN.height / 2) * scale;
  // The column stands well clear of SV-1's left side, a slide's width or so.
  const envelopeAcross = ENVELOPE_SIZE.height * scale;
  const queueX = Math.max(
    envelopeAcross * 0.5 + 24,
    Math.min(x * 0.5, x - envelopeAcross * 0.5 - SLIDE_SIZE * scale * 0.55)
  );
  return {
    device: { scale, x, y },
    queueX,
    slotY,
    stride: ENVELOPE_SIZE.width * scale * 0.52,
    viewport: { height, width },
  };
};

/** Deterministic jitter in -1..1 for an index and a salt. */
const jitter = (index: number, salt: number) => {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43_758.5453;
  return (value - Math.floor(value)) * 2 - 1;
};

/**
 * An envelope's pose in the column: the current one level with the slot,
 * the others above and below it, each set down by hand (a little off the
 * line, a little turned), opening towards SV-1.
 */
export const getQueueEnvelopePose = (
  layout: ViewerLayout,
  index: number,
  current: number
): Pose => {
  const { device, queueX, slotY, stride } = layout;
  const step = index - current;
  // The slide sits off the envelope's centre; centre the slide on the slot.
  const slide = rotateOffset(
    SLIDE_IN_ENVELOPE.x * device.scale,
    SLIDE_IN_ENVELOPE.y * device.scale,
    90
  );
  return {
    rotate: 90 + jitter(index, 1) * 5,
    scale: device.scale,
    x:
      queueX -
      slide.x +
      jitter(index, 2) * 14 * device.scale * 0.5 -
      Math.min(Math.abs(step), 4) * 3,
    y: slotY + step * stride + jitter(index, 3) * 6,
  };
};

/** The slide inside SV-1, behind the display, square to it. */
export const getInsertedSlidePose = (layout: ViewerLayout): Pose => {
  const { device, slotY } = layout;
  return {
    rotate: 0,
    scale: device.scale,
    x: device.x + (SV1_SCREEN.x + SV1_SCREEN.width * 0.42) * device.scale,
    y: slotY,
  };
};

/**
 * Halfway in: the slide square to the slot, just touching SV-1's side, the
 * pose it passes through on its way in and out.
 */
export const getSlotMouthPose = (layout: ViewerLayout): Pose => {
  const { device, slotY } = layout;
  return {
    rotate: 0,
    scale: device.scale,
    x: device.x - (SLIDE_SIZE / 2 - 6) * device.scale,
    y: slotY,
  };
};

/** Whether the slot can take the slide at the slot line: it fits the opening. */
export const SLOT_FITS_SLIDE = SV1_SLOT.y1 - SV1_SLOT.y0 > SLIDE_SIZE;

/** Maps a desk-local pose through SV-1's on-screen origin and scale. */
export const toScreenPose = (
  pose: Pose,
  origin: { x: number; y: number },
  scale: number
): Pose => ({
  rotate: pose.rotate,
  scale: pose.scale * scale,
  x: origin.x + pose.x * scale,
  y: origin.y + pose.y * scale,
});
