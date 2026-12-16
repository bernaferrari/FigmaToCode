import React, { useState, useRef, useEffect, useId } from "react";
import { HelpCircle, Check } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

interface FormFieldProps {
  // Common props
  label: string;
  initialValue: string | number;
  onValueChange: (value: string | number) => void;
  placeholder?: string;
  helpText?: string;

  // Validation props
  type?: "text" | "number" | "json";
  min?: number;
  max?: number;
  suffix?: string;

  // For text input validation
  isValidText?: (value: string) => boolean;
  hint?: (value: string) => React.ReactNode;
  disallowedMessage?: string;

  // Optional preview (for text inputs)
  showPreview?: boolean;
  previewExamples?: string[];
  previewTransform?: (value: string, example: string) => React.ReactNode;
}

const FormField = React.memo(
  ({
    label,
    initialValue,
    onValueChange,
    placeholder,
    helpText,
    type = "text",
    min,
    max,
    suffix,
    isValidText,
    hint,
    disallowedMessage = "Input cannot contain spaces",
    showPreview = false,
    previewExamples = ["flex"],
    previewTransform,
  }: FormFieldProps) => {
    // Use internal state to manage the input value
    const [inputValue, setInputValue] = useState(String(initialValue));
    const [isFocused, setIsFocused] = useState(false);
    const [hasChanges, setHasChanges] = useState(false);
    const [showSuccess, setShowSuccess] = useState(false);
    const inputId = useId();
    const inputRef = useRef<HTMLInputElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // Update internal state when initialValue changes (from parent)
    useEffect(() => {
      setInputValue(String(initialValue));
      setHasChanges(false);
    }, [initialValue]);

    useEffect(() => {
      if (!showSuccess) return;
      const timer = setTimeout(() => setShowSuccess(false), 1500);
      return () => clearTimeout(timer);
    }, [showSuccess]);

    // The same draft can be valid for Tailwind 3 but invalid for 4. Derive
    // errors from the current rules, even when the field hasn't been edited.
    const errorMessage = React.useMemo(() => {
      if (type === "text")
        return isValidText && !isValidText(inputValue) ? disallowedMessage : "";
      if (type === "number") {
        if (!inputValue) return "Please enter a valid number";
        if (/[^0-9]/.test(inputValue)) return "Only numbers are allowed";
        const number = Number(inputValue);
        if (min !== undefined && number < min) return `Minimum value is ${min}`;
        if (max !== undefined && number > max) return `Maximum value is ${max}`;
        return "";
      }
      if (!inputValue.trim()) return "";
      try {
        const config: unknown = JSON.parse(inputValue);
        if (!config || typeof config !== "object" || Array.isArray(config))
          return "Configuration must be a JSON object";
        for (const [key, names] of Object.entries(config)) {
          if (
            !Array.isArray(names) ||
            names.some((name) => typeof name !== "string")
          )
            return `Enter an array of font names for "${key}"`;
        }
        return "";
      } catch {
        return "Enter a valid JSON configuration";
      }
    }, [inputValue, type, min, max, isValidText, disallowedMessage]);
    const hasError = errorMessage !== "";

    const handleChange = (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      const newValue = e.target.value;
      setInputValue(newValue);
      setShowSuccess(false);
      setHasChanges(newValue !== String(initialValue));
    };

    const applyChanges = () => {
      if (!hasChanges || hasError) return;

      if (type === "number") {
        const numValue = parseInt(inputValue, 10);
        if (!isNaN(numValue)) {
          onValueChange(numValue);
        }
      } else {
        onValueChange(inputValue);
      }

      setHasChanges(false);

      // Show success indicator briefly
      setShowSuccess(true);
    };

    const handleBlur = () => {
      setIsFocused(false);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        applyChanges();
        inputRef.current?.blur();
      }
    };

    const handleTextareaKeyDown = (
      e: React.KeyboardEvent<HTMLTextAreaElement>,
    ) => {
      // Only apply changes on Ctrl+Enter or Command+Enter for textarea
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        applyChanges();
        textareaRef.current?.blur();
      }
    };

    // Default preview transform for text prefixes
    const defaultPreviewTransform = (value: string, example: string) => (
      <div className="flex items-center gap-1.5">
        <div className="py-0.5 px-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-sm text-xs font-mono">
          <span className="text-green-500 dark:text-green-400">{value}</span>
          <span className="text-blue-500 dark:text-blue-400">{example}</span>
        </div>
        <span className="text-xs text-gray-400 dark:text-gray-500">→</span>
        <div className="py-0.5 px-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-sm text-xs font-mono text-blue-500 dark:text-blue-400">
          {example}
        </div>
      </div>
    );

    const renderPreview = previewTransform || defaultPreviewTransform;

    return (
      <div className="mt-2 mb-1">
        <div className="flex items-center gap-1.5 mb-1.5">
          <label
            htmlFor={inputId}
            className="text-xs font-medium text-gray-700 dark:text-gray-300"
          >
            {label}
          </label>

          {helpText && (
            <Tooltip>
              <TooltipTrigger
                render={<span className="inline-flex cursor-help" />}
              >
                <HelpCircle className="w-3 h-3 text-gray-400" />
              </TooltipTrigger>
              <TooltipContent>{helpText}</TooltipContent>
            </Tooltip>
          )}

          {showSuccess && !hasError && (
            <span className="text-xs text-green-500 flex items-center gap-1 animate-fade-in-out">
              <Check className="w-3 h-3" /> Applied
            </span>
          )}
        </div>

        <div className="flex w-full items-start gap-2">
          <div className="flex-1 flex flex-col">
            <div className="flex items-center">
              {type === "json" ? (
                <textarea
                  id={inputId}
                  aria-invalid={hasError}
                  ref={textareaRef}
                  value={inputValue}
                  onChange={handleChange}
                  onFocus={() => setIsFocused(true)}
                  onBlur={handleBlur}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder={placeholder}
                  rows={5}
                  className={`p-1.5 px-2.5 text-sm w-full transition-all focus:outline-hidden rounded-md font-mono resize-y
                    ${
                      hasError
                        ? "border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20"
                        : isFocused
                          ? "border border-green-400 dark:border-green-600 ring-1 ring-green-300 dark:ring-green-800 bg-white dark:bg-neutral-800"
                          : "border border-gray-300 dark:border-gray-600 bg-white dark:bg-neutral-800 hover:border-gray-400 dark:hover:border-gray-500"
                    }`}
                />
              ) : (
                <input
                  id={inputId}
                  aria-invalid={hasError}
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={handleChange}
                  onFocus={() => setIsFocused(true)}
                  onBlur={handleBlur}
                  onKeyDown={handleKeyDown}
                  placeholder={placeholder}
                  className={`p-1.5 px-2.5 text-sm w-full transition-all focus:outline-hidden ${
                    suffix ? "rounded-l-md" : "rounded-md"
                  } ${
                    hasError
                      ? "border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20"
                      : isFocused
                        ? "border border-green-400 dark:border-green-600 ring-1 ring-green-300 dark:ring-green-800 bg-white dark:bg-neutral-800"
                        : "border border-gray-300 dark:border-gray-600 bg-white dark:bg-neutral-800 hover:border-gray-400 dark:hover:border-gray-500"
                  }`}
                />
              )}

              {suffix && (
                <span
                  className="py-1.5 px-2.5 text-sm border border-l-0 border-gray-300 dark:border-gray-600 
                bg-gray-100 dark:bg-gray-700 rounded-r-md text-gray-700 dark:text-gray-300"
                >
                  {suffix}
                </span>
              )}
            </div>

            {hasError && (
              <p className="text-xs text-red-500 mt-1">{errorMessage}</p>
            )}
          </div>

          {hasChanges && (
            <button
              onClick={applyChanges}
              disabled={hasError}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                hasError
                  ? "bg-gray-200 text-gray-500 dark:bg-gray-800 dark:text-gray-600 cursor-not-allowed"
                  : "bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:hover:bg-green-900/50"
              }`}
            >
              Done
            </button>
          )}
        </div>

        {hint && !hasError && (
          <p className="mt-1 text-xs text-muted-foreground">
            {hint(inputValue)}
          </p>
        )}
        {showPreview && inputValue && !hasError && (
          <div className="flex flex-col w-full mt-2.5 rounded-md bg-gray-50 dark:bg-gray-800/50 p-2.5 border border-gray-200 dark:border-gray-700">
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
              Preview{hasChanges ? " (not applied yet)" : ""}:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {previewExamples.map((example) => (
                <React.Fragment key={example}>
                  {renderPreview(inputValue, example)}
                </React.Fragment>
              ))}
            </div>

            {hasChanges && (
              <p className="text-xs text-amber-500 dark:text-amber-400 mt-2 italic">
                Press Enter or click Done to apply changes
              </p>
            )}
          </div>
        )}
      </div>
    );
  },
);

FormField.displayName = "FormField";

export default FormField;
