"use no memo";

import { useEffect, useState } from "react";

export const SWAG_RETURN_MS = 1100;

/** Keeps expanded stickers mounted while they glide back under the cover. */
export function useRetainExpandedSwags(isExpanded: boolean) {
  const [retainExpandedSwags, setRetainExpandedSwags] = useState(isExpanded);
  useEffect(() => {
    if (isExpanded) {
      setRetainExpandedSwags(true);
      return;
    }
    const timer = setTimeout(
      () => setRetainExpandedSwags(false),
      SWAG_RETURN_MS
    );
    return () => clearTimeout(timer);
  }, [isExpanded]);
  return retainExpandedSwags;
}
