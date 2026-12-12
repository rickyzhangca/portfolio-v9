import { type RefObject, useEffect, useRef } from "react";

interface VisibilityStyleSnapshot {
  display: string;
  isTransparent: boolean;
  visibility: string;
}

const getVisibilityStyleSnapshot = (
  style: CSSStyleDeclaration
): VisibilityStyleSnapshot => {
  const opacity = Number.parseFloat(style.opacity);
  return {
    display: style.display,
    isTransparent: Number.isFinite(opacity) && opacity <= 0,
    visibility: style.visibility,
  };
};

const hasHiddenAncestor = (video: HTMLVideoElement) => {
  const videoStyle = window.getComputedStyle(video);
  if (
    videoStyle.display === "none" ||
    videoStyle.visibility === "hidden" ||
    videoStyle.visibility === "collapse"
  ) {
    return true;
  }

  let ancestor = video.parentElement;
  while (ancestor) {
    const style = window.getComputedStyle(ancestor);
    const opacity = Number.parseFloat(style.opacity);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse" ||
      (Number.isFinite(opacity) && opacity <= 0)
    ) {
      return true;
    }
    ancestor = ancestor.parentElement;
  }

  return false;
};

const visibilityStylesChanged = (
  record: MutationRecord,
  styleSnapshots: Map<Element, VisibilityStyleSnapshot>
) => {
  if (record.attributeName === "class") {
    return true;
  }

  if (
    record.attributeName !== "style" ||
    !(record.target instanceof HTMLElement)
  ) {
    return false;
  }

  const previous = styleSnapshots.get(record.target);
  const current = getVisibilityStyleSnapshot(record.target.style);
  styleSnapshots.set(record.target, current);

  return (
    previous?.display !== current.display ||
    previous?.visibility !== current.visibility ||
    previous?.isTransparent !== current.isTransparent
  );
};

interface VideoVisibilityHandlers {
  onHidden: () => void;
  onVisible: () => void;
  setIsVisible: (visible: boolean) => void;
}

export function useVideoVisibility(
  videoRef: RefObject<HTMLVideoElement | null>,
  { onHidden, onVisible, setIsVisible }: VideoVisibilityHandlers
) {
  const isVisibleRef = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on mount; the callbacks are stable state setters from the caller
  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    let latestEntry: IntersectionObserverEntry | null = null;
    const setVisibility = (visible: boolean) => {
      if (isVisibleRef.current === visible) {
        return;
      }

      isVisibleRef.current = visible;
      setIsVisible(visible);

      if (visible) {
        onVisible();
      } else {
        video.pause();
        onHidden();
      }
    };

    const updateVisibility = () => {
      if (!latestEntry) {
        return;
      }

      setVisibility(latestEntry.isIntersecting && !hasHiddenAncestor(video));
    };

    if (typeof IntersectionObserver !== "undefined") {
      const handleIntersection: IntersectionObserverCallback = (entries) => {
        const entry = entries.find((candidate) => candidate.target === video);
        if (entry) {
          latestEntry = entry;
          updateVisibility();
        }
      };

      const observerOptions: IntersectionObserverInit = {
        rootMargin: "0px",
        threshold: 0.1,
      };
      const observer = new IntersectionObserver(
        handleIntersection,
        observerOptions
      );
      observer.observe(video);

      const styleSnapshots = new Map<Element, VisibilityStyleSnapshot>();
      const styleObserver =
        typeof MutationObserver === "undefined"
          ? null
          : new MutationObserver((records) => {
              let visibilityMayHaveChanged = false;
              for (const record of records) {
                visibilityMayHaveChanged =
                  visibilityStylesChanged(record, styleSnapshots) ||
                  visibilityMayHaveChanged;
              }

              if (visibilityMayHaveChanged) {
                updateVisibility();
              }
            });

      if (styleObserver) {
        let ancestor = video.parentElement;
        while (ancestor) {
          if (ancestor instanceof HTMLElement) {
            styleSnapshots.set(
              ancestor,
              getVisibilityStyleSnapshot(ancestor.style)
            );
          }
          styleObserver.observe(ancestor, {
            attributeFilter: ["class", "style"],
            attributes: true,
          });
          ancestor = ancestor.parentElement;
        }
      }

      return () => {
        observer.disconnect();
        styleObserver?.disconnect();
      };
    }

    const updateViewportFallback = () => {
      const bounds = video.getBoundingClientRect();
      const withinViewport =
        bounds.bottom >= 0 &&
        bounds.top <= window.innerHeight &&
        bounds.right >= 0 &&
        bounds.left <= window.innerWidth;
      setVisibility(withinViewport && !hasHiddenAncestor(video));
    };

    window.addEventListener("scroll", updateViewportFallback, true);
    window.addEventListener("resize", updateViewportFallback);
    updateViewportFallback();

    return () => {
      window.removeEventListener("scroll", updateViewportFallback, true);
      window.removeEventListener("resize", updateViewportFallback);
    };
  }, []);
}
