// ============================================================================
// Interaction Policy Types
// ============================================================================

/**
 * How a card responds to click/activation
 */
export type ActivationType =
  | "none" // No activation behavior
  | "open-modal" // Opens a modal (resume, about)
  | "toggle-focus"; // Toggles focused zoom state (macbook, street map)

/**
 * How a card responds to drag interactions
 */
export type DragPolicy =
  | "full" // Entire card is draggable
  | "handle" // Only a specific handle is draggable
  | "none"; // Card is not draggable

/**
 * Interaction policy for a card kind
 */
export interface InteractionPolicy {
  /** How the card responds to activation */
  activate: ActivationType;
  /** How the card responds to drag */
  drag: DragPolicy;
  /** Optional scale factor when focused (used by macbook) */
  focusScale?: number;
}
