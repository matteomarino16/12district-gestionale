import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/providers";
import { ThemeInit } from "@/components/theme/theme-init";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "12 District", template: "%s · 12 District" },
  description: "Gestionale negozio 12 District: cassa, magazzino, etichette",
  robots: { index: false, follow: false },
  applicationName: "12 District",
  // Aggiunta alla schermata Home di iPhone: si apre a schermo intero come un'app.
  appleWebApp: { capable: true, title: "12 District", statusBarStyle: "default" },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Necessario per le aree sicure (env(safe-area-inset-*)) dell'iPhone.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="it" suppressHydrationWarning className="h-full antialiased">
      <head>
        <ThemeInit />
      </head>
      <body className="min-h-full bg-background text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
