"use client";

import { useEffect, useRef, useState } from "react";
import { CameraIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type Controls = { stop: () => void };

/**
 * Lettura del barcode con la fotocamera del telefono/tablet (posteriore).
 * La libreria viene caricata solo quando si apre lo scanner.
 */
export function CameraScanner({ onDetected, label = "Fotocamera", className }: { onDetected: (code: string) => void; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} className={className}>
        <CameraIcon /> {label}
      </Button>
      {open && (
        <ScannerOverlay
          onClose={() => setOpen(false)}
          onDetected={(c) => {
            setOpen(false);
            onDetected(c);
          }}
        />
      )}
    </>
  );
}

function ScannerOverlay({ onClose, onDetected }: { onClose: () => void; onDetected: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);
  const onDetectedRef = useRef(onDetected);
  useEffect(() => {
    onDetectedRef.current = onDetected;
  });

  useEffect(() => {
    let controls: Controls | undefined;
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError("La fotocamera richiede una connessione sicura (https) e un browser compatibile.");
          return;
        }
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        if (cancelled || !videoRef.current) return;
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false },
          videoRef.current,
          (result) => {
            if (result && !done.current) {
              done.current = true;
              navigator.vibrate?.(60);
              onDetectedRef.current(result.getText());
            }
          },
        );
        if (cancelled) controls.stop();
      } catch (err) {
        const name = (err as { name?: string })?.name;
        setError(name === "NotAllowedError" ? "Permesso fotocamera negato: abilitalo nelle impostazioni del browser." : "Impossibile avviare la fotocamera.");
      }
    })();
    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/90 p-4" role="dialog" aria-label="Scanner fotocamera">
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-black">
        <video ref={videoRef} className="aspect-[3/4] w-full object-cover" muted playsInline />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgb(0_0_0/35%)]" />
      </div>
      <p className="text-center text-sm text-white/80">{error ?? "Inquadra il barcode dell'etichetta"}</p>
      <Button type="button" variant="secondary" onClick={onClose}>
        <XIcon /> Chiudi
      </Button>
    </div>
  );
}
