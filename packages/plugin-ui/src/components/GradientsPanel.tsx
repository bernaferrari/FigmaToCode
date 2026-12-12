import type { LinearGradientConversion } from "types";
import { PaletteSwatch } from "./PaletteSwatch";

const GradientsPanel = (props: {
  gradients: LinearGradientConversion[];
  disabled?: boolean;
}) => {
  return (
    <div className="bg-card border w-full rounded-lg p-3 flex flex-col gap-2">
      <div className="p-0 pb-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
            {/* <div className="w-4 h-4 rounded-full bg-linear-to-r from-blue-500 via-purple-500 to-pink-500"></div> */}
            Gradients
          </h2>
          <span className="text-xs bg-muted dark:bg-muted px-2 py-1 rounded-xl text-muted-foreground">
            {props.gradients.length} gradient
            {props.gradients.length > 1 ? "s" : ""}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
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
