import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import "./globals.css";
import { SwRegister } from "./sw-register";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage" });

export const metadata: Metadata = {
  title: "Red Médicos — Salud a domicilio",
  description:
    "Profesionales de la salud verificados a domicilio en Quito. Médicos, enfermería, fisioterapia y más.",
  manifest: "/manifest.json",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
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
        {children}
      </body>
    </html>
  );
}
