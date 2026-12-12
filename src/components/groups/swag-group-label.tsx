"use no memo";

import { lazy, useEffect, useState } from "react";
import { whenPageIdle } from "@/hooks/page-idle";

const loadSwagLabel = () =>
  import("./swag-label").then((module) => ({ default: module.SwagLabel }));
export const SwagLabel = lazy(loadSwagLabel);

export function useSwagLabelReady(isExpanded: boolean) {
  const [labelsReady, setLabelsReady] = useState(false);
  useEffect(() => {
    if (!isExpanded || labelsReady) {
      return;
    }
    let active = true;
    loadSwagLabel().then(() => {
      if (active) {
        setLabelsReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, [isExpanded, labelsReady]);
  useEffect(() => {
    if (labelsReady) {
      return;
    }
    let active = true;
    whenPageIdle()
      .then(loadSwagLabel)
      .then(() => {
        if (active) {
          setLabelsReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, [labelsReady]);
  return labelsReady;
}
