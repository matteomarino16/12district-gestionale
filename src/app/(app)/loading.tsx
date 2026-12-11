import { Skeleton } from "@/components/ui/skeleton";

/**
 * Mostrato subito al tocco di un link mentre il server prepara la pagina.
 * Con questo file Next.js precarica in anticipo le pagine dinamiche fino a qui,
 * quindi la navigazione risponde all'istante anche su rete mobile.
 */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Caricamento" className="animate-in fade-in duration-300">
      <div className="mb-6 space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-3xl" />
        ))}
      </div>
      <div className="space-y-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-3xl" />
        ))}
      </div>
    </div>
  );
}
