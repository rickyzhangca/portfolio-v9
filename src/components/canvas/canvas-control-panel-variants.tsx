import { useAtom } from "jotai";
import { useCallback } from "react";
import { paperPlaneVariantAtom } from "@/context/atoms";
import {
  DEFAULT_PAPER_PLANE_VARIANT,
  PAPER_PLANE_VARIANTS,
} from "@/lib/origami-plane";
import { CanvasControlActions } from "./canvas-control-actions";
import { RadioOption } from "./canvas-control-panel-radio";
import { FIELDSET, SECTION_LABEL } from "./canvas-control-panel-shared";

/**
 * Physical variants for objects on the desk (starting with the folded paper
 * airplane model, which unfolds into a flat sheet and refolds live).
 */
export const VariantsPanel = () => {
  const [planeVariant, setPlaneVariant] = useAtom(paperPlaneVariantAtom);
  const handleReset = useCallback(() => {
    setPlaneVariant(DEFAULT_PAPER_PLANE_VARIANT);
  }, [setPlaneVariant]);

  return (
    <>
      <fieldset className={FIELDSET}>
        <legend className={SECTION_LABEL}>Paper airplane</legend>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 px-1">
          {PAPER_PLANE_VARIANTS.map((option) => (
            <RadioOption
              isActive={planeVariant === option.value}
              key={option.value}
              label={option.label}
              onSelect={setPlaneVariant}
              value={option.value}
            />
          ))}
        </div>
      </fieldset>
      <CanvasControlActions
        isResetDisabled={planeVariant === DEFAULT_PAPER_PLANE_VARIANT}
        onReset={handleReset}
        resetLabel="Reset variants"
      />
    </>
  );
};
