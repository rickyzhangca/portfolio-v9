import {
  type SyntheticEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useVideoVisibility } from "./markdown-video-visibility";

const DEFAULT_VIDEO_ASPECT_RATIO = "16 / 9";

interface MarkdownVideoProps {
  alt?: string;
  src: string;
}

export const MarkdownVideo = ({ src, alt }: MarkdownVideoProps) => {
  const [aspectRatio, setAspectRatio] = useState(DEFAULT_VIDEO_ASPECT_RATIO);
  const [isReady, setIsReady] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [isAutoplayBlocked, setIsAutoplayBlocked] = useState(false);
  const [hasError, setHasError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const currentSourceRef = useRef(src);

  useEffect(() => {
    if (currentSourceRef.current === src) {
      return;
    }

    currentSourceRef.current = src;
    setIsReady(false);
    setIsAutoplayBlocked(false);
    setHasError(false);
  }, [src]);

  useVideoVisibility(videoRef, {
    onHidden: () => {
      setIsReady(false);
      setIsAutoplayBlocked(false);
    },
    onVisible: () => setHasError(false),
    setIsVisible,
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!(isVisible && video) || video.getAttribute("src") !== src) {
      return;
    }

    let isCurrentPlaybackRequest = true;
    const handlePlaybackFailure = (error: unknown) => {
      if (!isCurrentPlaybackRequest) {
        return;
      }

      const errorName =
        error &&
        typeof error === "object" &&
        "name" in error &&
        typeof error.name === "string"
          ? error.name
          : undefined;

      if (errorName === "NotAllowedError") {
        setIsAutoplayBlocked(true);
      } else if (errorName !== "AbortError") {
        setHasError(true);
      }
    };

    try {
      video.play().catch(handlePlaybackFailure);
    } catch (error) {
      handlePlaybackFailure(error);
    }

    return () => {
      isCurrentPlaybackRequest = false;
    };
  }, [isVisible, src]);

  const showVideo = isReady || isAutoplayBlocked;
  const handleError = useCallback(() => {
    setIsAutoplayBlocked(false);
    setHasError(true);
  }, []);
  const handleLoadedMetadata = useCallback(
    (event: SyntheticEvent<HTMLVideoElement>) => {
      const { videoWidth, videoHeight } = event.currentTarget;
      if (videoWidth > 0 && videoHeight > 0) {
        setAspectRatio(`${videoWidth / videoHeight}`);
      }
    },
    []
  );
  const handlePlaying = useCallback(() => {
    setIsReady(true);
    setHasError(false);
  }, []);

  return (
    <span className="relative mt-4 w-full not-last:mb-4">
      <span
        aria-hidden={true}
        className="bg-background3 pointer-events-none absolute inset-0 transition-opacity"
        style={{ opacity: showVideo ? 0 : 1 }}
      />
      <video
        aria-label={alt}
        autoPlay={isVisible}
        className="outline-border/50 h-full w-full outline transition-opacity"
        controls={isAutoplayBlocked}
        loop
        muted
        onError={handleError}
        onLoadedMetadata={handleLoadedMetadata}
        onPlaying={handlePlaying}
        playsInline
        preload={isVisible ? "auto" : "none"}
        ref={videoRef}
        src={isVisible ? src : undefined}
        style={{
          aspectRatio,
          borderRadius: 12,
          opacity: showVideo ? 1 : 0,
        }}
      />
      {hasError ? (
        <span
          className="bg-background3 text-foreground2 absolute inset-0 flex items-center justify-center rounded-xl text-sm"
          role="alert"
        >
          Video could not be loaded.
        </span>
      ) : null}
    </span>
  );
};
