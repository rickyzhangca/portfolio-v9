import { MAX_LIVE_CARDS } from "./folder-renderer-constants";
import { parseCssTransform2D } from "./folder-renderer-transform";

export const readInlineOpacity = (el: HTMLElement | null): number => {
  if (!el) {
    return 1;
  }
  const raw = el.style.opacity;
  if (raw === "") {
    return 1;
  }
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0;
};

export const parseCardBoxSize = (
  raw: string | undefined
): readonly [number, number] => {
  if (!raw) {
    return [350, 350];
  }
  const parts = raw.split(",");
  const w = Number.parseFloat(parts[0] ?? "");
  const h = Number.parseFloat(parts[1] ?? "");
  return [
    Number.isFinite(w) && w > 0 ? w : 350,
    Number.isFinite(h) && h > 0 ? h : 350,
  ];
};

export const readLiveCardElements = (
  stackRootEl: HTMLElement | null
): readonly (HTMLElement | null)[] => {
  if (!stackRootEl) {
    return [null, null, null];
  }
  return [
    stackRootEl.querySelector<HTMLElement>('[data-folder-card="0"]'),
    stackRootEl.querySelector<HTMLElement>('[data-folder-card="1"]'),
    stackRootEl.querySelector<HTMLElement>('[data-folder-card="2"]'),
  ];
};

/**
 * The cover's hover opening: it foreshortens around its spine (`scaleX`,
 * origin at the left edge), so the pocket maps folder px into its own px.
 */
export const readCoverOpen = (stackRootEl: HTMLElement | null) =>
  stackRootEl?.querySelector<HTMLElement>("[data-folder-open]") ?? null;

export const ROTATE_Y_RE = /rotateY\(\s*(-?[\d.]+)deg\s*\)/iu;

/**
 * How far the cover is open, radians, free edge lifted toward the viewer:
 * Motion writes `rotateY(-10deg)` on `[data-folder-open]` while it springs.
 */
export const readCoverOpenAngle = (coverOpenEl: HTMLElement | null) => {
  const match = ROTATE_Y_RE.exec(coverOpenEl?.style.transform ?? "");
  const degrees = match ? Number.parseFloat(match[1] ?? "0") : 0;
  return Number.isFinite(degrees) ? Math.max(0, (-degrees * Math.PI) / 180) : 0;
};

export const buildLiveSignature = (
  cards: readonly (HTMLElement | null)[],
  coverRepulsionEl: HTMLElement | null,
  coverOpenEl: HTMLElement | null = null
): string => {
  let sig = `${coverRepulsionEl?.style.transform ?? ""}~${coverOpenEl?.style.transform ?? ""}`;
  for (let i = 0; i < MAX_LIVE_CARDS; i += 1) {
    const card = cards[i] ?? null;
    if (!card) {
      sig += "|";
      continue;
    }
    const parent = card.parentElement;
    sig += `|${card.dataset.folderCardSize ?? ""};${card.style.transform};${card.style.opacity};${parent?.style.transform ?? ""};${parent?.style.opacity ?? ""}`;
  }
  return sig;
};

export interface LiveCardMatricesResult {
  count: number;
  /** 24 floats = 3 cards × (row0: invA, invC, invTx, opacity; row1: invB, invD, invTy, valid). */
  matrices: Float32Array;
  signature: string;
}

/**
 * Reads `[data-folder-card="0..2"]` inline transforms & opacities (plus repulsion
 * frame offsets) with zero layout reflow and outputs exact inverse 2×3 matrices
 * mapping cover local px `(px, py)` -> card UV `(u, v) ∈ [0..1] × [0..1]`.
 */
export const readLiveCardInverseMatrices = (
  stackRootEl: HTMLElement | null,
  coverRepulsionEl: HTMLElement | null,
  _coverSize?: { height: number; width: number },
  target?: Float32Array
): LiveCardMatricesResult => {
  const matrices = target ?? new Float32Array(MAX_LIVE_CARDS * 8);
  matrices.fill(0);
  const cards = readLiveCardElements(stackRootEl);
  const coverOpenEl = readCoverOpen(stackRootEl);
  const signature = buildLiveSignature(cards, coverRepulsionEl, coverOpenEl);
  if (!stackRootEl) {
    return { count: 0, matrices, signature };
  }
  const coverRep = parseCssTransform2D(coverRepulsionEl?.style.transform ?? "");
  const openScaleX = Math.max(
    0.5,
    parseCssTransform2D(coverOpenEl?.style.transform ?? "")[0]
  );
  let count = 0;

  for (let k = 0; k < MAX_LIVE_CARDS; k += 1) {
    const cardEl = cards[k] ?? null;
    if (!cardEl) {
      continue;
    }
    const parentEl = cardEl.parentElement;
    const opacity = readInlineOpacity(cardEl) * readInlineOpacity(parentEl);
    if (opacity <= 0.001) {
      continue;
    }
    const [cardW, cardH] = parseCardBoxSize(cardEl.dataset.folderCardSize);
    const cardRep = parseCssTransform2D(parentEl?.style.transform ?? "");
    const cardM = parseCssTransform2D(cardEl.style.transform);

    // Combine card transform with relative repulsion offset into cover local px.
    const tx = (cardM[4] + (cardRep[4] - coverRep[4])) / openScaleX;
    const ty = cardM[5] + (cardRep[5] - coverRep[5]);
    const A = (cardM[0] * cardW) / openScaleX;
    const B = cardM[1] * cardW;
    const C = (cardM[2] * cardH) / openScaleX;
    const D = cardM[3] * cardH;
    const det = A * D - B * C;
    if (Math.abs(det) < 1e-6) {
      continue;
    }
    const invDet = 1 / det;
    const base = k * 8;
    matrices[base] = D * invDet;
    matrices[base + 1] = -C * invDet;
    matrices[base + 2] = (C * ty - D * tx) * invDet;
    matrices[base + 3] = opacity;
    matrices[base + 4] = -B * invDet;
    matrices[base + 5] = A * invDet;
    matrices[base + 6] = (B * tx - A * ty) * invDet;
    matrices[base + 7] = 1;
    count += 1;
  }

  return { count, matrices, signature };
};

// ---------------------------------------------------------------------------
// Public renderer types
// ---------------------------------------------------------------------------
