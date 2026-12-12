import { PaperPlaneCard } from "@/cards/fun-project/paper-plane-card";
import { MacbookCard } from "@/cards/macbook/macbook-card";
import type { CardInstance } from "@/cards/registry";
import { StreetmapCard } from "@/cards/streetmap/streetmap-card";
import { SwagCoverCard } from "@/cards/swag-cover/swag-cover-card";
import { TimecarCard } from "@/cards/timecar/timecar-card";
import type { RenderCardProps } from "./render-card";

interface DesktopCardProps extends Omit<RenderCardProps, "card"> {
  card: Extract<
    CardInstance,
    { kind: "funproject" | "macbook" | "streetmap" | "swagcover" | "timecar" }
  >;
}

export function renderDesktopCard({
  canvasScale = 1,
  card,
  isFocused = false,
  launchTick,
  obscured = false,
  onMeasure,
  onWarmProjects,
}: DesktopCardProps) {
  switch (card.kind) {
    case "macbook":
      return <MacbookCard content={card.content} isFocused={isFocused} />;
    case "funproject":
      return (
        <PaperPlaneCard
          canvasScale={canvasScale}
          launchTick={launchTick}
          onMeasure={onMeasure}
          onWarmProjects={onWarmProjects}
          size={card.size}
        />
      );
    case "swagcover":
      return <SwagCoverCard content={card.content} />;
    case "streetmap":
      return <StreetmapCard content={card.content} isFocused={isFocused} />;
    case "timecar":
      return <TimecarCard content={card.content} obscured={obscured} />;
    default: {
      const exhaustive: never = card;
      return exhaustive;
    }
  }
}
