import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PERIOD_LABELS, type Period } from "@/lib/calculations/period";

/** Campi periodo per le ListToolbar: preset oppure intervallo dal/al. */
export function PeriodFields({ period }: { period: Period }) {
  return (
    <>
      <NativeSelect name="periodo" defaultValue={period.preset === "custom" ? "" : period.preset} aria-label="Periodo">
        {(["day", "week", "month", "quarter", "year", "all"] as const).map((p) => (
          <NativeSelectOption key={p} value={p}>
            {PERIOD_LABELS[p]}
          </NativeSelectOption>
        ))}
        {period.preset === "custom" && <NativeSelectOption value="">Intervallo</NativeSelectOption>}
      </NativeSelect>
      <Input type="date" name="dal" defaultValue={period.preset === "custom" ? (period.from ?? "") : ""} className="w-auto" aria-label="Dal" />
      <Input type="date" name="al" defaultValue={period.preset === "custom" ? (period.to ?? "") : ""} className="w-auto" aria-label="Al" />
    </>
  );
}
