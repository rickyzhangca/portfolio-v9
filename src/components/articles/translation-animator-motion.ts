import { SETTLE_EASING, SPACE, TOKEN } from "./translation-animator-constants";

/**
 * Splits a chunk into one box per word (per character in Chinese) so it can
 * move while still wrapping like text: a chunk-sized box cannot break across
 * lines, and the paragraph turned ragged while it moved.
 */
export function tokenize(element: HTMLElement) {
  const text = element.textContent ?? "";
  const tokens: HTMLSpanElement[] = [];
  const nodes = (text.match(TOKEN) ?? []).map((part) => {
    if (SPACE.test(part)) {
      return document.createTextNode(part);
    }
    const token = document.createElement("span");
    token.className = "translation-token";
    token.textContent = part;
    tokens.push(token);
    return token;
  });
  element.replaceChildren(...nodes);
  return tokens;
}

export interface Place {
  height: number;
  left: number;
  top: number;
}

/** How far a word slides off its old line and onto its new one, in lines. */
const TRAVEL_SLIDE = 0.8;
/** Where in the move it is out of sight, between the two lines. */
const TRAVEL_HANDOFF = 0.45;

/**
 * Keyframes that bring a word from `from` back to where it now sits. On its
 * own line it slides along the line. A word that changes line does not cut
 * diagonally across the text: it travels the way reading does, sliding off
 * the end of its old line and in from the start of the new one (backwards,
 * when it moves up), fading out of sight between the two.
 */
export function travelKeyframes(from: Place, to: Place): Keyframe[] {
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  if (Math.abs(dy) < Math.max(from.height, to.height) / 2) {
    return [
      { easing: SETTLE_EASING, transform: `translate(${dx}px, ${dy}px)` },
      { transform: "translate(0, 0)" },
    ];
  }
  // Down the page is onward in reading order: leave rightward, arrive from
  // the left. Up the page, the reverse.
  const onward = dy < 0 ? 1 : -1;
  const slide = to.height * TRAVEL_SLIDE * onward;
  return [
    {
      easing: "cubic-bezier(0.4, 0, 1, 1)",
      offset: 0,
      opacity: 1,
      transform: `translate(${dx}px, ${dy}px)`,
    },
    {
      offset: TRAVEL_HANDOFF - 0.01,
      opacity: 0,
      transform: `translate(${dx + slide}px, ${dy}px)`,
    },
    {
      easing: "cubic-bezier(0, 0, 0.2, 1)",
      offset: TRAVEL_HANDOFF + 0.01,
      opacity: 0,
      transform: `translate(${-slide}px, 0)`,
    },
    { offset: 1, opacity: 1, transform: "translate(0, 0)" },
  ];
}

export function flip(
  elements: readonly HTMLElement[],
  mutate: () => void,
  duration: number
) {
  const before = elements.map((element) => element.getBoundingClientRect());
  mutate();
  elements.forEach((element, index) => {
    const from = before[index];
    if (!from) {
      return;
    }
    const to = element.getBoundingClientRect();
    if (
      Math.abs(from.left - to.left) < 0.5 &&
      Math.abs(from.top - to.top) < 0.5
    ) {
      return;
    }
    element.animate(travelKeyframes(from, to), { duration });
  });
}
