import type { MovementType, ShopifyPushStatus } from "@/generated/prisma/client";

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  LOAD: "Carico",
  SALE: "Vendita",
  RETURN: "Rientro",
  ADJUST: "Rettifica",
  VOID: "Annullo",
  ONLINE: "Sito",
};

export const PUSH_LABELS: Record<ShopifyPushStatus, string> = {
  SENDING: "In invio",
  SENT: "Inviato a Shopify",
  FAILED: "Errore Shopify",
  SKIPPED: "Compreso nell'allineamento",
};
