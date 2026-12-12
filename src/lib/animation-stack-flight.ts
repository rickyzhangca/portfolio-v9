import { TRANSITIONS } from "./animation-presets";
import {
  FLIGHT_LEAD,
  FLIGHT_SCALE_DELAY_S,
  FLIGHT_SCALE_SPRING,
  FLIGHT_TRAIL,
  FLIGHT_TRAIL_DELAY_S,
  LOWER_ROW_SCALE_DELAY_RATIO,
  MIN_SEQUENCED_TRAVEL_PX,
  RETURN_COVER_ENTRY_RATIO,
  RETURN_FADE_DELAY_S,
  RETURN_LEAD,
  RETURN_SCALE_SPRING,
  RETURN_SHRINK_AT_WALL,
  RETURN_TRAIL,
  RETURN_WALL_MARGIN_PX,
  type StackFlight,
  type StackFlightPath,
} from "./animation-stack-constants";
import {
  getOpenClearTime,
  getSpringCrossingTime,
  getStackFlightDelay,
} from "./animation-stack-timing";

/**
 * Per-property transitions for one card leaving or entering its folder.
 * A folder is a pocket sealed on top, left and bottom and open only on the
 * right: out of the folder, lower-row cards clear the right edge before
 * dropping below the bottom wall; back in, x is timed so lower-row cards have
 * risen to the pocket opening by the moment they cross the cover's right edge.
 */
export const getStackFlightTransition = (
  index: number,
  count: number,
  flight: StackFlight,
  path?: StackFlightPath
) => {
  const delay = getStackFlightDelay(index, count, flight);
  const lead = {
    ...(flight === "out" ? FLIGHT_LEAD : RETURN_LEAD),
    delay,
  };
  let trailDelay = FLIGHT_TRAIL_DELAY_S;
  let scaleDelay = flight === "out" ? delay + FLIGHT_SCALE_DELAY_S : delay;
  let fadeDelay = flight === "out" ? delay : delay + RETURN_FADE_DELAY_S;
  if (path) {
    const travelX = Math.abs(path.to.x - path.from.x);
    if (flight === "out") {
      const isLowerRow = path.to.y - path.from.y > MIN_SEQUENCED_TRAVEL_PX;
      const clearTime = getOpenClearTime(path);
      trailDelay = isLowerRow ? clearTime : 0;
      scaleDelay =
        delay +
        (isLowerRow
          ? clearTime * LOWER_ROW_SCALE_DELAY_RATIO
          : FLIGHT_SCALE_DELAY_S);
    } else {
      const riseY = path.from.y - path.to.y;
      const isLowerRow = riseY > MIN_SEQUENCED_TRAVEL_PX;
      const yAlignFraction = isLowerRow
        ? Math.min(
            0.985,
            Math.max(0.5, (riseY - RETURN_WALL_MARGIN_PX) / riseY)
          )
        : 0;
      const yAlignTime = isLowerRow
        ? getSpringCrossingTime(RETURN_LEAD, yAlignFraction)
        : 0;
      const xReachWallFraction =
        travelX > 0
          ? Math.min(
              0.92,
              Math.max(0, (path.from.x - path.coverWidth) / travelX)
            )
          : 0;
      const xReachWallTime =
        travelX > 0
          ? getSpringCrossingTime(RETURN_TRAIL, xReachWallFraction)
          : 0;
      trailDelay = isLowerRow ? Math.max(0, yAlignTime - xReachWallTime) : 0;
      const scaleReachTime = getSpringCrossingTime(
        RETURN_SCALE_SPRING,
        RETURN_SHRINK_AT_WALL
      );
      scaleDelay = Math.max(
        delay,
        delay + trailDelay + xReachWallTime - scaleReachTime
      );
      if (travelX > 0) {
        const entryFraction = Math.min(
          0.85,
          Math.max(
            0.45,
            (path.from.x - path.coverWidth * RETURN_COVER_ENTRY_RATIO) / travelX
          )
        );
        fadeDelay =
          delay +
          trailDelay +
          getSpringCrossingTime(RETURN_TRAIL, entryFraction);
      }
    }
  }
  const trail = {
    ...(flight === "out" ? FLIGHT_TRAIL : RETURN_TRAIL),
    delay: delay + trailDelay,
  };
  const scale = {
    ...(flight === "out" ? FLIGHT_SCALE_SPRING : RETURN_SCALE_SPRING),
    delay: scaleDelay,
  };
  return {
    opacity: {
      ...TRANSITIONS.opacity,
      delay: fadeDelay,
    },
    rotate: trail,
    scale,
    x: flight === "out" ? lead : trail,
    y: flight === "out" ? trail : lead,
  };
};
