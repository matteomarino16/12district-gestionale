"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlugZapIcon, UploadCloudIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { syncToShopifyAction, testShopifyAction } from "@/modules/shopify/actions";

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
