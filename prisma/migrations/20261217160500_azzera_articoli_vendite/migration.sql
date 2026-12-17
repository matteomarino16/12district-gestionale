-- Azzeramento richiesto dal negozio il 17/12/2026, prima di caricare gli articoli veri:
-- elimina articoli, varianti, foto, vendite, carichi e movimenti di magazzino.
-- Restano utenti, fornitori, clienti, newsletter, contatori e registro attività.
-- Su un database nuovo (tabelle vuote) non fa nulla.
DELETE FROM "StockMovement";
DELETE FROM "SaleLine";
DELETE FROM "Sale";
DELETE FROM "PurchaseLine";
DELETE FROM "PurchaseDocument";
DELETE FROM "ProductImage";
DELETE FROM "ProductVariant";
DELETE FROM "Product";
