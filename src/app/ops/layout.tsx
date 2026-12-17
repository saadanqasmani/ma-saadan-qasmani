import type { Metadata } from "next";
import localFont from "next/font/local";
import "./ops.css";

/*
 * The workroom's own root layout.
 *
 * Two people share this, nobody else sees it, and it looks nothing like the
 * site it sits on. Its own fonts, its own palette, its own ground.
 */

const opsDisplay = localFont({
  src: [
    { path: "../../fonts/sora/sora-500.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/sora/sora-600.woff2", weight: "600", style: "normal" },
    { path: "../../fonts/sora/sora-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--ops-font-display",
  display: "swap",
});

const opsBody = localFont({
  src: [
    { path: "../../fonts/inter/inter-400.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/inter/inter-500.woff2", weight: "500", style: "normal" },
    { path: "../../fonts/inter/inter-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--ops-font-body",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Consider It Done",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

export default function OpsLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${opsDisplay.variable} ${opsBody.variable}`}>
      <body className="ops">{children}</body>
    </html>
  );
}
