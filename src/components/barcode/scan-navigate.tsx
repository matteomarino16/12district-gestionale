"use client";

import { usePathname, useRouter } from "next/navigation";
import { ScanInput } from "./scan-input";

/** Lettura di un codice che apre la stessa pagina con ?q=codice. */
export function ScanNavigate({ placeholder }: { placeholder?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  return <ScanInput placeholder={placeholder} onScan={(code) => router.push(`${pathname}?q=${encodeURIComponent(code)}`)} />;
}
