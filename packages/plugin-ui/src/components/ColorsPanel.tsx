import { SolidColorConversion } from "types";
import { PaletteSwatch } from "./PaletteSwatch";

const ColorsPanel = (props: {
  colors: SolidColorConversion[];
  disabled?: boolean;
}) => {
  // Helper function to format complex color values
  const formatColorValue = (value: string) => {
    // Extract CSS variable name if present
    if (value.includes("var(--")) {
      const varMatch = value.match(/var\(--([\w-]+)/);
      return varMatch ? `--${varMatch[1]}` : value;
    }
    return value;
  };

  return (
    <div className="bg-card border w-full rounded-lg p-3 flex flex-col gap-2">
      <div className="p-0 pb-1">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
            Color palette
          </h2>
          <span className="text-xs bg-muted dark:bg-muted px-2 py-1 rounded-xl text-muted-foreground">
            {props.colors.length} color{props.colors.length > 1 ? "s" : ""}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(86px,1fr))] gap-2">
        {props.colors.map((color) => {
          const hex = `#${color.hex}`;
          const opacity = color.opacity ?? 1;
          const textClass =
            opacity < 1
              ? "rounded bg-background px-1 text-foreground"
              : color.contrastWhite > color.contrastBlack
                ? "text-white"
                : "text-black";
          return (
            <PaletteSwatch
              key={JSON.stringify([hex, opacity, color.exportValue])}
              value={color.exportValue}
              label={`Copy color ${color.exportValue}`}
              background={hex}
              opacity={opacity}
              disabled={props.disabled}
            >
              <span
                className={`max-w-full truncate font-semibold ${textClass}`}
              >
                {color.colorName || hex}
                {opacity < 1 && ` · ${Math.round(opacity * 100)}%`}
              </span>
              {color.exportValue !== hex && (
                <span
                  className={`mt-0.5 max-w-full truncate text-[10px] ${textClass}`}
                >
                  {formatColorValue(color.exportValue)}
                </span>
              )}
            </PaletteSwatch>
          );
        })}
      </div>
    </div>
  );
};
export default ColorsPanel;
