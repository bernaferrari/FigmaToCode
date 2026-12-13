import React from "react";
import { Button } from "./ui/button";

type Option = {
  value: string;
  label: string;
};

interface FrameworkTabsProps {
  label: string;
  options: Option[];
  selectedValue: string;
  onChange: (value: string) => void;
}

const FrameworkTabs: React.FC<FrameworkTabsProps> = ({
  label,
  options,
  selectedValue,
  onChange,
}) => {
  return (
    <fieldset
      className={
        options.length === 2
          ? "min-w-0 w-20 shrink-0"
          : "@container min-w-0 flex-[1_1_176px]"
      }
    >
      <legend className="mb-2 text-xs font-medium text-muted-foreground">
        {label}
      </legend>
      <div
        className={`grid gap-1 rounded-lg bg-muted p-1 ${options.length === 2 ? "grid-cols-2" : options.length === 4 ? "grid-cols-2 @[358px]:grid-cols-[auto_auto_auto_auto]" : "grid-flow-col auto-cols-auto"}`}
      >
        {options.map((option) => {
          const isSelected = option.value === selectedValue;
          return (
            <Button
              variant="ghost"
              size="sm"
              key={option.value}
              onClick={() => onChange(option.value)}
              aria-pressed={isSelected}
              className={`min-h-7 h-auto rounded-md px-0.5 @[220px]:px-1.5 py-1 text-xs whitespace-normal leading-4 ${
                isSelected
                  ? "bg-background text-foreground shadow-sm ring-1 ring-border hover:bg-background hover:text-foreground dark:hover:bg-background"
                  : "text-muted-foreground hover:bg-muted-foreground/10 hover:text-muted-foreground dark:hover:bg-muted-foreground/10"
              }`}
            >
              {option.label}
            </Button>
          );
        })}
      </div>
    </fieldset>
  );
};

export default FrameworkTabs;
