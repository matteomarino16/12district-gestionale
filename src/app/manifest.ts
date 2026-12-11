import type { MetadataRoute } from "next";

/** Manifest PWA: permette di aggiungere il gestionale alla schermata Home (iPhone, Android, desktop). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "12 District · Gestionale",
    short_name: "12 District",
    description: "Cassa, magazzino ed etichette del negozio",
    lang: "it",
    dir: "ltr",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#000000",
    theme_color: "#f5f5f7",
    categories: ["business", "shopping", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Cassa", url: "/cassa", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Verifica barcode", url: "/cerca", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
