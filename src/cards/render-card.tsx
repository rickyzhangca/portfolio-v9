import { memo, useLayoutEffect, useRef } from "react";
import { AboutCard } from "@/cards/about/about-card";
import { ArticleCard } from "@/cards/article/article-card";
import { CoverCard } from "@/cards/cover/cover-card";
import { FolderCoverCard } from "@/cards/folder-cover/folder-cover-card";
import { FunProjectCard } from "@/cards/fun-project/fun-project-card";
import { PaperPlaneCard } from "@/cards/fun-project/paper-plane-card";
import { Id1Card } from "@/cards/id1/id1-card";
import { MacbookCard } from "@/cards/macbook/macbook-card";
import { ProfilePicCard } from "@/cards/profilepic/profilepic-card";
import { ProjectCard } from "@/cards/project/project-card";
import type { CardInstance } from "@/cards/registry";
import { ResumeCard } from "@/cards/resume/resume-card";
import { StickyNoteCard } from "@/cards/stickynote/stickynote-card";
import { StreetmapCard } from "@/cards/streetmap/streetmap-card";
import { SwagCoverCard } from "@/cards/swag-cover/swag-cover-card";
import { TimecarCard } from "@/cards/timecar/timecar-card";
import { tw } from "@/lib/utils";

interface RenderCardProps {
  canvasScale?: number;
  captionDelay?: number;
  card: CardInstance;
  className?: string;
  isExpanded?: boolean;
  isFlying?: boolean;
  isFocused?: boolean;
  launchTick?: number;
  obscured?: boolean;
  onMeasure?: (height: number) => void;
  onSelectProject?: (
    index: number,
    origin: { x: number; y: number },
    keycapRect: DOMRect,
    trigger: HTMLElement
  ) => void;
  onWarmProjects?: () => void;
  priority?: boolean;
}

/**
 * Generic card renderer that routes to the appropriate card component
 * based on the card kind from the registry.
 */
const RenderCardComponent = ({
  canvasScale = 1,
  captionDelay,
  card,
  className,
  isExpanded = true,
  isFlying = false,
  isFocused = false,
  launchTick,
  obscured = false,
  onMeasure,
  onSelectProject,
  onWarmProjects,
  priority,
}: RenderCardProps) => {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!(ref.current && onMeasure)) {
      return;
    }

    const element = ref.current;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const height =
          entry.borderBoxSize?.[0]?.blockSize ?? element.offsetHeight;
        if (height > 0 && height !== card.size.height) {
          onMeasure(height);
        }
      }
    });

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [onMeasure, card.size.height]);

  // Render the appropriate card component based on kind
  const renderContent = () => {
    switch (card.kind) {
      case "article":
        return <ArticleCard content={card.content} />;
      case "folder-cover":
        return <FolderCoverCard content={card.content} />;
      case "cover":
        return <CoverCard content={card.content} />;
      case "project":
        return (
          <ProjectCard
            captionDelay={captionDelay}
            content={card.content}
            isExpanded={isExpanded}
            isFlying={isFlying}
            priority={priority}
          />
        );
      case "resume":
        return <ResumeCard content={card.content} />;
      case "about":
        return <AboutCard content={card.content} />;
      case "id1":
        return <Id1Card content={card.content} size={card.size} />;
      case "stickynote":
        return <StickyNoteCard content={card.content} />;
      case "profilepic":
        return <ProfilePicCard content={card.content} />;
      case "macbook":
        return <MacbookCard content={card.content} isFocused={isFocused} />;
      case "funproject":
        if (card.content.entry === "plane") {
          return (
            <PaperPlaneCard
              canvasScale={canvasScale}
              launchTick={launchTick}
              onMeasure={onMeasure}
              onWarmProjects={onWarmProjects}
              size={card.size}
            />
          );
        }
        return (
          <FunProjectCard
            content={card.content}
            isExpanded={isExpanded}
            isFocused={isFocused}
            onMeasure={onMeasure}
            onSelectProject={onSelectProject}
            onWarmProjects={onWarmProjects}
          />
        );
      case "swagcover":
        return <SwagCoverCard content={card.content} />;
      case "streetmap":
        return <StreetmapCard content={card.content} isFocused={isFocused} />;
      case "timecar":
        return <TimecarCard content={card.content} obscured={obscured} />;
      default: {
        // Exhaustiveness check - if we get here, we have a bug
        const _exhaustive: never = card;
        return _exhaustive;
      }
    }
  };

  return (
    <div
      className={tw("flex flex-col", className)}
      ref={ref}
      style={{
        height: card.size.height ?? "auto",
        width: card.size.width ?? "auto",
      }}
    >
      {renderContent()}
    </div>
  );
};

export const RenderCard = memo(RenderCardComponent);
