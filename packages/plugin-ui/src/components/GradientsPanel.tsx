import type { LinearGradientConversion } from "types";
import { PaletteSwatch } from "./PaletteSwatch";

const GradientsPanel = (props: {
  gradients: LinearGradientConversion[];
  disabled?: boolean;
}) => {
  return (
    <div className="bg-card border w-full rounded-lg p-3 flex flex-col gap-2">
      <div className="p-0 pb-1">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
            Gradients
          </h2>
          <span className="text-xs bg-muted dark:bg-muted px-2 py-1 rounded-xl text-muted-foreground">
            {props.gradients.length} gradient
            {props.gradients.length > 1 ? "s" : ""}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(86px,1fr))] gap-2">
        {props.gradients.map((gradient, idx) => (
          <PaletteSwatch
            key={`${idx}:${gradient.exportValue}`}
            background={gradient.cssPreview}
            value={gradient.exportValue}
            label={`Copy gradient ${idx + 1}: ${gradient.exportValue}`}
            disabled={props.disabled}
          />
        ))}
      </div>
    </div>
  );
};
export default GradientsPanel;
