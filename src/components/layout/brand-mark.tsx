import { cn } from "@/lib/utils";

/** Marchio "12" su piastrella nera. */
export function BrandMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-[28%] bg-black font-black tracking-tighter text-white shadow-[inset_0_1px_0_oklch(1_0_0/18%),0_6px_16px_-6px_oklch(0_0_0/45%)]",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.44) }}
      aria-hidden
    >
      12
    </span>
  );
}
