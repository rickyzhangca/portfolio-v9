/** Reads the inline stacking z-index of a canvas item wrapper. */
export const readItemZIndex = (itemRoot: Element | null) => {
  if (!itemRoot) {
    return 0;
  }
  if (itemRoot instanceof HTMLElement && itemRoot.style.zIndex !== "") {
    return Number(itemRoot.style.zIndex) || 0;
  }
  const child = itemRoot.firstElementChild;
  if (child instanceof HTMLElement && child.style.zIndex !== "") {
    return Number(child.style.zIndex) || 0;
  }
  return 0;
};

/**
 * True when `caster` is painted visually above `receiver` on the desk:
 * higher canvas item zIndex, or equal zIndex and later in DOM order.
 */
export const isPaintedAbove = (
  casterItemRoot: Element | null,
  casterZIndex: number,
  receiverItemRoot: Element | null,
  receiverZIndex: number
) => {
  if (casterZIndex !== receiverZIndex) {
    return casterZIndex > receiverZIndex;
  }
  if (
    casterItemRoot &&
    receiverItemRoot &&
    casterItemRoot !== receiverItemRoot
  ) {
    return Boolean(
      // biome-ignore lint/suspicious/noBitwiseOperators: DOM compareDocumentPosition bitmask
      receiverItemRoot.compareDocumentPosition(casterItemRoot) &
        Node.DOCUMENT_POSITION_FOLLOWING
    );
  }
  return false;
};

export const readStackFrame = (element: Element | null) => {
  const frame = element?.closest<HTMLElement>("[data-repulsion-card-id]");
  if (!frame) {
    return null;
  }
  return { frame, zIndex: Number(frame.style.zIndex) || 0 };
};
