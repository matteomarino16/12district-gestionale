"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setProductFlagAction } from "@/modules/products/actions";

export function ProductFlagButton({ id, flag, value, label, icon }: { id: string; flag: "online" | "shopifySync" | "archived"; value: boolean; label: string; icon?: React.ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await setProductFlagAction([id], flag, value);
          if (!res.ok) toast.error(res.error);
          else {
            toast.success(res.message);
            router.refresh();
          }
        })
      }
    >
      {icon}
      {label}
    </Button>
  );
}
