import type { Metadata, Viewport } from "next";
import { Bungee, Rubik } from "next/font/google";
import "./play.css";

/*
 * Game night's own root layout. Nothing here belongs to the site it hides
 * in: its own fonts, its own loud palette, its own ground.
 */

const display = Bungee({
  variable: "--play-font-display",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const body = Rubik({
  variable: "--play-font-body",
  subsets: ["latin"],
  weight: ["400", "500", "700", "900"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Game Night",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

export const viewport: Viewport = {
  themeColor: "#1b0a3a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function PlayLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body className="play">{children}</body>
    </html>
  );
}
