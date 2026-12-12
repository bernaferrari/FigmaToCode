import { useEffect, useRef, useState } from "react";
import copy from "copy-to-clipboard";

export function useCopyFeedback(value: string, duration = 1500) {
  const latestRequest = useRef(0);
  const [result, setResult] = useState<{
    value: string;
    status: "copied" | "failed";
  } | null>(null);
  const current = result?.value === value ? result : null;

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), duration);
    return () => clearTimeout(timer);
  }, [duration, result]);

  const copyValue = async () => {
    const request = ++latestRequest.current;
    let copied = false;
    try {
      copied = await copy(value);
    } catch {
      // A denied clipboard write uses the same feedback as a failed fallback.
    }
    if (request === latestRequest.current) {
      setResult({ value, status: copied ? "copied" : "failed" });
    }
  };

  return { status: current?.status, copyValue };
}
