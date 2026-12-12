import type { Transition } from "framer-motion";
import type { ReactNode } from "react";

/**
 * Closing from further down than this, the reader text fades out while the
 * page slides back, done before the paper crossfades with the card (about a
 * tenth of a second in). A nudge this small slides home in time.
 */
export const RETURN_FADE_MIN_SCROLL = 16;
export const RETURN_FADE = { duration: 0.1, ease: "easeOut" } as const;

export interface ReaderShellProps {
  actions?: ReactNode;
  backdropExitDelay?: number;
  backdropTransition?: Transition;
  children: ReactNode;
  className?: string;
  clipDuringLayout?: boolean;
  contentLayoutId?: string;
  isOpen: boolean;
  layoutId?: string;
  onClose: (method?: "button" | "keyboard" | "outside_click") => void;
  onExitComplete?: () => void;
  paperAspectRatio?: number;
  /** Escape returns focus without Base UI forcing a visible focus ring. */
  suppressEscapeFocusRing?: boolean;
  title: string;
}
