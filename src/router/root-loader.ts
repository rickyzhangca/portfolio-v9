"use no memo";

import { useCallback, useEffect, useState } from "react";

/** Matches the placeholder's fade-out transition. */
const LOADER_EXIT_MS = 300;

export function useRootLoader() {
  // The placeholder stays until the canvas starts its entrance, then fades.
  const [loader, setLoader] = useState<"shown" | "leaving" | "gone">("shown");

  const handleCanvasEntrance = useCallback(() => {
    setLoader((current) => (current === "shown" ? "leaving" : current));
  }, []);

  useEffect(() => {
    if (loader !== "leaving") {
      return;
    }
    const timer = setTimeout(() => setLoader("gone"), LOADER_EXIT_MS);
    return () => clearTimeout(timer);
  }, [loader]);

  return { handleCanvasEntrance, loader };
}
