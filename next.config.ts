import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  // Cache Components disattivato: il gestionale è privato e ogni pagina dipende
  // dalla sessione e da dati sempre aggiornati, quindi il rendering è dinamico.
  cacheComponents: false,
  poweredByHeader: false,
  // Directory di build separata per il server dei test end-to-end.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@node-rs/argon2"],
  experimental: {
    // Le pagine già visitate restano nella cache del browser per 30 secondi: tornando indietro o
    // passando da una sezione all'altra la risposta è immediata. Ogni modifica (Server Action con
    // revalidatePath) svuota comunque la cache, quindi i dati mostrati restano aggiornati.
    staleTimes: { dynamic: 30 },
    // Le foto degli articoli arrivano già rimpicciolite dal browser (circa 0,3–1 MB).
    serverActions: { bodySizeLimit: "5mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
