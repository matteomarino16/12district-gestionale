"use client";

import { useEffect, useRef, useState } from "react";
import { ScanBarcodeIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CameraScanner } from "./camera-scanner";

/**
 * Campo per la pistola barcode (che "digita" il codice e preme Invio) con lettura da fotocamera.
 * Resta a fuoco così le letture successive finiscono qui.
 */
export function ScanInput({
  onScan,
  placeholder = "Spara il barcode o digita codice interno / articolo e premi Invio",
  autoFocus = true,
  busy,
  className,
}: {
  onScan: (code: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  busy?: boolean;
  className?: string;
}) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  const submit = (code: string) => {
    const c = code.trim();
    if (!c) return;
    onScan(c);
    setValue("");
    ref.current?.focus();
  };
  return (
    <div className={cn("flex gap-2", className)}>
      <div className="relative flex-1">
        <ScanBarcodeIcon className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={ref}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit(value);
            }
          }}
          placeholder={placeholder}
          className="h-12 pl-10 text-base"
          aria-label="Codice da cercare"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          inputMode="text"
          disabled={busy}
        />
      </div>
      <CameraScanner onDetected={submit} className="h-12" />
    </div>
  );
}
