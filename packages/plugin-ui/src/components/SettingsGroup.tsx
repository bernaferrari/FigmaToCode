import { useState, ReactNode } from "react";
import { LocalCodegenPreferenceOptions, PluginSettings } from "types";
import SelectableToggle from "./SelectableToggle";
import { ChevronDownIcon, SlidersHorizontal } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./ui/collapsible";

interface SettingsGroupProps {
  title: string;
  settings?: LocalCodegenPreferenceOptions[];
  alwaysExpanded?: boolean;
  selectedSettings?: PluginSettings | null;
  onPreferenceChanged?: (
    key: keyof PluginSettings,
    value: PluginSettings[keyof PluginSettings],
  ) => void;
  children?: ReactNode;
}

const SettingsGroup: React.FC<SettingsGroupProps> = ({
  title,
  settings = [],
  alwaysExpanded = false,
  selectedSettings,
  onPreferenceChanged,
  children,
}) => {
  const [expanded, setExpanded] = useState(alwaysExpanded);

  const hasContent = settings.length > 0 || children;

  if (!hasContent) {
    return null;
  }

  const options = settings.map((preference) => {
    const value = selectedSettings?.[preference.propertyName];
    return {
      ...preference,
      active:
        typeof value === "boolean" ? value : (preference.isDefault ?? false),
    };
  });
  const activeCount = options.filter((option) => option.active).length;
  return (
    <Collapsible
      open={expanded || alwaysExpanded}
      onOpenChange={setExpanded}
      className="w-full mb-2.5 last:mb-0"
    >
      {alwaysExpanded ? (
        <div className="flex items-center mb-1">
          <span className="text-xs font-semibold text-foreground">{title}</span>
        </div>
      ) : (
        <CollapsibleTrigger
          render={
            <button
              className="flex items-center gap-2 min-h-9 text-xs font-medium text-foreground w-full text-left border-t border-border pt-1"
              aria-label={`${expanded ? "Collapse" : "Expand"} ${title}`}
            />
          }
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span className="truncate">{title}</span>
          <span className="ml-auto text-[11px] text-muted-foreground">
            {activeCount} enabled
          </span>
          <ChevronDownIcon
            size={15}
            aria-hidden="true"
            className={expanded ? "rotate-180" : ""}
          />
        </CollapsibleTrigger>
      )}

      <CollapsibleContent>
        <div className="flex flex-col gap-2">
          {options.length > 0 && (
            <div className="divide-y divide-border">
              {options.map((preference) => (
                <SelectableToggle
                  key={preference.propertyName}
                  title={preference.label}
                  description={preference.description}
                  isSelected={preference.active}
                  onSelect={(value) => {
                    onPreferenceChanged?.(preference.propertyName, value);
                  }}
                />
              ))}
            </div>
          )}
          {children}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};

export default SettingsGroup;
