import { useEffect, useState } from "react";
import {
  STACK_FLIGHT_MS,
  STACK_RETURN_MS,
  type StackFlight,
} from "@/lib/animation";

export function useStackFlight(isExpanded: boolean) {
  const [retainExpandedCards, setRetainExpandedCards] = useState(isExpanded);
  useEffect(() => {
    if (isExpanded) {
      setRetainExpandedCards(true);
      return;
    }
    const timer = setTimeout(
      () => setRetainExpandedCards(false),
      STACK_RETURN_MS
    );
    return () => clearTimeout(timer);
  }, [isExpanded]);
  // Derived while rendering, not in an effect: the render that flips
  // isExpanded must already carry the flight transitions, or Motion starts
  // the cards with the hover spring.
  const [flight, setFlight] = useState<StackFlight | null>(null);
  const [flightFor, setFlightFor] = useState(isExpanded);
  if (flightFor !== isExpanded) {
    setFlightFor(isExpanded);
    setFlight(isExpanded ? "out" : "in");
  }
  useEffect(() => {
    if (!flight) {
      return;
    }
    const timer = setTimeout(() => setFlight(null), STACK_FLIGHT_MS);
    return () => clearTimeout(timer);
  }, [flight]);
  return { flight, retainExpandedCards };
}
