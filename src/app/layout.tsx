import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import "./globals.css";
import { SwRegister } from "./sw-register";
import { InstallPwa } from "./install-pwa";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage" });

export const metadata: Metadata = {
  title: "Red Médicos — Salud a domicilio",
  description:
    "Profesionales de la salud verificados a domicilio en Quito. Médicos, enfermería, fisioterapia y más.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Red Médicos" },
};

export const viewport: Viewport = {
  themeColor: "#0f5f5c",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body
        className={`${figtree.variable} ${bricolage.variable} font-sans antialiased bg-sand text-ink`}
      >
        <SwRegister />
        <InstallPwa />
        {children}
      </body>
    </html>
  );
}
