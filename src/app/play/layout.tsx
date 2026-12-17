import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./play.css";

/*
 * Game night's own root layout. Nothing here belongs to the site it hides
 * in: its own fonts, its own loud palette, its own ground.
 */

const playDisplay = localFont({
  src: [
    { path: "../../fonts/bungee/bungee-400.woff2", weight: "400", style: "normal" },
  ],
  variable: "--play-font-display",
  display: "swap",
});

const playBody = localFont({
  src: [
    { path: "../../fonts/rubik/rubik-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/rubik/rubik-500.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/rubik/rubik-700.woff2", weight: "700", style: "normal" },
    { path: "../../fonts/rubik/rubik-900.woff2", weight: "900", style: "normal" },
  ],
  variable: "--play-font-body",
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
    <html lang="en" className={`${playDisplay.variable} ${playBody.variable}`}>
      <body className="play">{children}</body>
    </html>
  );
}
