import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import "./globals.css";

const geist = Geist({ subsets: ["latin", "latin-ext"], variable: "--font", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Loxo: descubre, planifica y vive tus viajes", template: "%s · Loxo" },
  description: "Descubre destinos, genera itinerarios sobre un mapa real y lleva todo tu viaje en un solo lugar.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Loxo", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f6f8" }, { media: "(prefers-color-scheme: dark)", color: "#0f1012" }] };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="es" className={geist.variable} data-theme="claro" suppressHydrationWarning><body><Shell>{children}</Shell></body></html>;
}
