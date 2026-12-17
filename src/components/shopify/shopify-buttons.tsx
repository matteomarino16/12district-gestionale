"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { DownloadCloudIcon, PlugZapIcon, RefreshCwIcon, RotateCcwIcon, UploadCloudIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { importOrdersAction, retryStockPushAction, syncToShopifyAction, testShopifyAction, updateAllShopifyAction } from "@/modules/shopify/actions";

type Variant = "default" | "outline" | "ghost";

/** Carica su Shopify gli articoli indicati (vuoto = tutti quelli spuntati). */
export function ShopifySyncButton({ ids, label = "Carica su Shopify", variant = "outline", size = "default" }: { ids: string[]; label?: string; variant?: Variant; size?: "default" | "sm" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant={variant}
      size={size}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await syncToShopifyAction(ids);
          if (res.ok) toast.success(res.message, { duration: 8000 });
          else toast.error(res.error, { duration: 10000 });
          router.refresh();
        })
      }
    >
      <UploadCloudIcon /> {pending ? "Carico su Shopify…" : label}
    </Button>
  );
}

export function ShopifyTestButton() {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await testShopifyAction();
          if (res.ok) toast.success(res.message);
          else toast.error(res.error, { duration: 10000 });
        })
      }
    >
      <PlugZapIcon /> {pending ? "Provo…" : "Prova collegamento Shopify"}
    </Button>
  );
}

/** "Aggiorna tutto": ordini online, articoli e quantità. Prosegue da solo a lotti se gli articoli sono tanti. */
export function ShopifyUpdateAllButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        start(async () => {
          let offset: number | undefined = 0;
          const id = toast.loading("Aggiorno il sito: ordini, articoli e quantità…");
          while (offset !== undefined) {
            const res = await updateAllShopifyAction(offset);
            if (!res.ok) {
              toast.error(res.error, { id, duration: 12000 });
              break;
            }
            toast.success(res.message, { id, duration: 10000 });
            offset = res.nextOffset;
          }
          router.refresh();
        })
      }
    >
      <RefreshCwIcon className={pending ? "animate-spin" : undefined} /> {pending ? "Aggiorno…" : "Aggiorna tutto"}
    </Button>
  );
}

export function ShopifyImportOrdersButton({ variant = "outline" }: { variant?: Variant }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant={variant}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await importOrdersAction();
          if (res.ok) toast.success(res.message);
          else toast.error(res.error, { duration: 10000 });
          router.refresh();
        })
      }
    >
      <DownloadCloudIcon /> {pending ? "Leggo gli ordini…" : "Importa ordini ora"}
    </Button>
  );
}

export function ShopifyRetryButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await retryStockPushAction();
          if (res.ok) toast.success(res.message);
          else toast.error(res.error, { duration: 10000 });
          router.refresh();
        })
      }
    >
      <RotateCcwIcon /> {pending ? "Invio…" : "Riprova invio"}
    </Button>
  );
}
