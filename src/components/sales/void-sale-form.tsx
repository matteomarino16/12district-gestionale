"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BanIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { voidSaleAction } from "@/modules/sales/actions";

export function VoidSaleForm({ saleId }: { saleId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!open)
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        <BanIcon /> Annulla operazione
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (es. registrata per errore)" className="w-72" autoFocus aria-label="Motivo dell'annullamento" />
      <Button
        variant="destructive"
        disabled={pending || !reason.trim()}
        onClick={() =>
          start(async () => {
            const res = await voidSaleAction(saleId, reason);
            if (!res.ok) toast.error(res.error);
            else {
              toast.success(res.message);
              setOpen(false);
              router.refresh();
            }
          })
        }
      >
        {pending && <Loader2Icon className="animate-spin" />} Conferma annullo
      </Button>
      <Button variant="ghost" onClick={() => setOpen(false)}>
        Chiudi
      </Button>
    </div>
  );
}
