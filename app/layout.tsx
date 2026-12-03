import type { Metadata } from "next";
import { Inter, Manrope } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

export const metadata: Metadata = {
  applicationName: "AEQUAN",
  title: "AEQUAN · Imaging & Clinical Simulation",
  description:
    "Piattaforma universitaria di simulazione clinica per la formazione in radiologia. Solo uso didattico, non è un dispositivo medico.",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="it" className={`${inter.variable} ${manrope.variable} h-full antialiased`}>
      <body className="min-h-full bg-[#eef1ef] font-sans text-[#141a18]">{children}</body>
    </html>
  );
}
