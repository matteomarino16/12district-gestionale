# Gestionale 12 District

Gestionale web del negozio di abbigliamento **12 District**: cassa con barcode, cambi e resi, magazzino con
taglie e colori, etichette, carichi da bolle/fatture e storico vendite. Interfaccia in italiano, EUR, Europe/Rome.

Costruito sulla base di *MM-gestionale* (Next.js 16 · React 19 · PostgreSQL · Prisma 7 · Tailwind 4 · login con Argon2).

## Funzioni

| Sezione | Cosa fa |
| --- | --- |
| **Dashboard** | Incasso, guadagno, pezzi e sconti di oggi e del mese; grafico 30 giorni; più venduti; taglie esaurite. |
| **Cassa** (`/cassa`) | *Vendita*: spari i barcode, sconto facoltativo in % o €, pagamento. *Cambio*: spari il capo vecchio (compare la **data di acquisto** del cliente e il prezzo pagato), poi il nuovo: calcola la **differenza** da pagare o restituire. *Reso*: rimborso. Prezzi e costi letti dal database, giacenze aggiornate in un'unica transazione. |
| **Storico vendite** | Righe con data, codice interno, codice articolo, descrizione, settore, stagione, taglia, colore, quantità, prezzo, sconto, venduto, guadagno. Totali: venduto, entrate, resi, cambi, guadagno. Filtri per periodo/tipo/settore/stagione/taglia/colore, export CSV. Annullo di un'operazione con motivo (giacenze ripristinate). |
| **Articoli** | Ricerca per codice interno, codice articolo, barcode, descrizione; filtri settore, stagione, taglia, colore, venduto sì/no, online, Shopify, fornitore. Costo (quanto paga 12 District) e prezzo di vendita. Spunte *Online* e *Shopify* per riga o in blocco, **export CSV nel formato di importazione Shopify**. |
| **Scheda articolo** | Tabella incrociata colori × taglie (giacenza e venduti), barcode per variante (modificabile con l'EAN del brand), rettifica giacenza, storico vendite e movimenti. |
| **Tabella incrociata** | Spari un barcode o scrivi il codice interno → tabella colori × taglie. |
| **Inventario** | Tutti i capi per colore/taglia con filtri stagione, settore, online, giacenza; valore a costo e al pubblico; export CSV. |
| **Carico magazzino** | Documenti (bolla/DDT o fattura) con data, numero, nome e fornitore (anche nuovo, con tipo). Si carica sparando i barcode oppure creando un nuovo articolo direttamente sul documento. |
| **Etichette** | Codice prodotto, taglia, colore, prezzo e barcode Code 128. Rotolo (una per pagina: Zebra, Brother QL, Dymo…) o foglio A4; formato in mm salvato nel browser. Stampa per articolo, per selezione o per documento di carico (una per pezzo). |
| **Verifica barcode** | Spari un'etichetta (pistola o fotocamera del telefono): prezzo, giacenza e date di acquisto del cliente. |

### Barcode, pistola e telefono
- La **pistola barcode** USB/Bluetooth funziona come tastiera: i campi di lettura restano a fuoco e il codice + Invio viene elaborato.
- La **fotocamera** (pulsante *Fotocamera*) usa la camera posteriore del telefono/tablet; richiede https in produzione.
- Ogni combinazione colore/taglia ha un barcode: se non indicato si genera un EAN-13 interno con prefisso `20` (riservato all'uso in negozio).
- Il codice interno dell'articolo (es. `000001`) si genera da solo se lasciato vuoto; scansionarlo apre la scelta di colore/taglia.

## Installazione

```bash
npm install
cp .env.example .env    # imposta DATABASE_URL
npm run db:migrate
npm run admin:create -- --email tu@esempio.it --name "Roberto"
npm run dev
```

Dati di prova facoltativi (solo su database senza articoli): `npm run db:seed`.

## Comandi

| Comando | Descrizione |
| --- | --- |
| `npm run dev` | server di sviluppo |
| `npm run build` / `npm start` | produzione |
| `npm test` | test unitari e di integrazione (usa `TEST_DATABASE_URL`, svuotato a ogni esecuzione) |
| `npm run typecheck` / `npm run lint` | controlli |

## Architettura

```
prisma/schema.prisma        Supplier, Product, ProductVariant, Sale, SaleLine, PurchaseDocument, PurchaseLine, StockMovement
src/modules/products        articoli, varianti, barcode, ricerca per codice, tabella incrociata
src/modules/sales           calcolo totali (calc.ts, testato), vendita/cambio/reso, annullo
src/modules/purchases       documenti di carico
src/modules/reports         storico, totali, inventario (SQL)
src/lib/barcode             Code 128 ed EAN-13 senza dipendenze
src/app/(app)/…             pagine; src/app/api/*-export CSV
```

- Denaro in `NUMERIC(12,2)` e `decimal.js`; lo sconto è ripartito sulle righe con somma esatta.
- Ogni variazione di giacenza è un `StockMovement` (carico, vendita, rientro, rettifica, annullo).
- I capi rientrati in un cambio/reso sono collegati alla riga di vendita originale: non si può rendere due volte lo stesso pezzo e il rimborso è il prezzo effettivamente pagato.
