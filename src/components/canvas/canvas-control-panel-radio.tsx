import { useCallback, useState } from "react";
import { Checkbox } from "@/components/liquid-glass/controls/Checkbox";

interface RadioOptionProps<Value extends string> {
  isActive: boolean;
  label: string;
  onSelect: (value: Value) => void;
  value: Value;
}

/**
 * One exclusive option as a round glass checkbox (behaves as a radio: checking
 * one selects it, and unchecking the active one is refused). The kit's checkbox
 * keeps its own state, so a refused press remounts it (`key`) to stay checked.
 */
export const RadioOption = <Value extends string>({
  isActive,
  label,
  onSelect,
  value,
}: RadioOptionProps<Value>) => {
  const [refusals, setRefusals] = useState(0);
  const handleChange = useCallback(
    (checked: boolean) => {
      if (checked) {
        onSelect(value);
      } else {
        setRefusals((count) => count + 1);
      }
    },
    [onSelect, value]
  );
  return (
    <div className="w-fit [&_label]:-ml-3 [&_label]:pl-3">
      <Checkbox
        checked={isActive}
        key={refusals}
        label={label}
        onChange={handleChange}
        shape="circle"
        size="sm"
      />
    </div>
  );
};
