import type { ItemId } from "@/lib/play/race/sim";
import { ITEMS } from "@/lib/play/race/sim";

/*
 * Every power-up's own icon, drawn once and used twice: on the buttons, and
 * as the thing standing in the street. Good ones sit in a round gold medal,
 * throwables in a round blue one, bad ones in a red spiked badge, so the
 * shape alone tells you whether to grab it or swerve.
 */

const INK = "#1a0826";

const ART: Record<ItemId, string> = {
  beer: `<path d="M44 46h40v44a7 7 0 0 1-7 7H51a7 7 0 0 1-7-7z" fill="#ffb31f"/><path d="M50 54h7v36h-7zM63 54h7v36h-7z" fill="#ffd976"/><path d="M84 54h9a9 9 0 0 1 9 9v12a9 9 0 0 1-9 9h-9" fill="none" stroke="${INK}" stroke-width="12"/><path d="M84 54h9a9 9 0 0 1 9 9v12a9 9 0 0 1-9 9h-9" fill="none" stroke="#ffe9b0" stroke-width="5"/><path d="M40 48c-6-10 4-18 11-14 3-9 18-9 21 0 9-5 19 4 13 14-3 6-9 4-10 9-1 6-8 5-9 0-4 5-11 4-13-1-5 2-11-2-13-8z" fill="#fffaf0"/><path d="M44 50v40a7 7 0 0 0 7 7h26a7 7 0 0 0 7-7V50" fill="none"/>`,
  smoke: `<path d="M34 92l44-30 8 11-44 28c-5 3-12-5-8-9z" fill="#fff6e2"/><path d="M34 92l14-9 7 11-13 7c-5 3-12-5-8-9z" fill="#d9b27a"/><path d="M78 62l11-6 6 9-9 8z" fill="#ff6a2b"/><path d="M95 52c-9-8 6-14-3-24M82 48c-10-8 4-13-4-22" fill="none" stroke="${INK}" stroke-width="10"/><path d="M95 52c-9-8 6-14-3-24M82 48c-10-8 4-13-4-22" fill="none" stroke="#b7ff8a" stroke-width="5"/>`,
  elaichi: `<path d="M35 88C30 58 58 32 93 36c4 34-22 62-52 58z" fill="#8bd450"/><path d="M40 89C48 66 66 48 90 39M52 92C62 76 76 58 92 42M36 78C42 60 58 46 80 37" fill="none" stroke="#4f9a2c" stroke-width="4"/><path d="M34 95l9-8" stroke="#a5773e" stroke-width="7"/>`,
  raita: `<path d="M32 62h64c0 20-12 34-32 34S32 82 32 62z" fill="#3aa0e8"/><path d="M36 70h56" stroke="#bfe6ff" stroke-width="5"/><ellipse cx="64" cy="60" rx="34" ry="12" fill="#fffdf6"/><path d="M80 52c4-10-3-14 2-22 6 7 10 14 4 23z" fill="#fffdf6"/><circle cx="52" cy="60" r="4" fill="#7cc84c"/><circle cx="66" cy="64" r="4" fill="#ff7a59"/><circle cx="76" cy="58" r="3.5" fill="#7cc84c"/>`,
  chili: `<path d="M44 40c18-8 44 4 48 34 1 10-3 18-9 24 1-22-14-30-28-34-9-3-17-14-11-24z" fill="#ff2f2f"/><path d="M52 47c14-2 27 8 32 24" fill="none" stroke="#ff9d8a" stroke-width="5"/><path d="M46 42c-3-8-11-9-13-13l7-4c5 3 8 7 10 14z" fill="#4fae3a"/><path d="M38 98c-8-10 2-14 0-24 9 6 16 14 10 24z" fill="#ffb31f"/>`,
  nazar: `<circle cx="64" cy="64" r="34" fill="#1546c9"/><circle cx="64" cy="64" r="23" fill="#fdfdff"/><circle cx="64" cy="64" r="16" fill="#46b6ff"/><circle cx="64" cy="64" r="8" fill="#0b0f2e"/><path d="M40 50a28 28 0 0 1 16-14" fill="none" stroke="#9cc4ff" stroke-width="5"/>`,
  pickle: `<path d="M44 42h40v8c6 4 8 8 8 14v26a7 7 0 0 1-7 7H43a7 7 0 0 1-7-7V64c0-6 2-10 8-14z" fill="#b8e36a"/><path d="M41 32h46v12H41z" fill="#8a5a2b"/><path d="M50 88c-6-10-3-22 4-26 6 6 7 18 2 26zM70 90c-4-12 0-22 9-26 5 8 3 20-3 27z" fill="#4e8f2a"/>`,
  brownie: `<path d="M34 60l34-14 28 14-32 16z" fill="#8a5232"/><path d="M34 60l30 16v20L34 80z" fill="#5a321c"/><path d="M96 60L64 76v20l32-16z" fill="#6d3f25"/><path d="M66 58c-8-6-12-14-11-22 7 2 9 7 11 11 1-8 1-13 4-18 4 6 4 12 3 18 4-4 8-7 14-7-1 8-7 15-16 18z" fill="#7ddc4b"/>`,
  soap: `<rect x="34" y="58" width="60" height="32" rx="14" fill="#ff9ccf"/><path d="M44 68h34" stroke="#ffe0f0" stroke-width="6"/><circle cx="50" cy="44" r="10" fill="#d8f4ff"/><circle cx="72" cy="38" r="13" fill="#eafaff"/><circle cx="90" cy="50" r="7" fill="#d8f4ff"/>`,
};

function badge(kind: "throw" | "good" | "bad"): string {
  if (kind === "bad") {
    const pts = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      const r = i % 2 ? 49 : 61;
      return `${(64 + Math.cos(a) * r).toFixed(1)},${(64 + Math.sin(a) * r).toFixed(1)}`;
    }).join(" ");
    return `<polygon points="${pts}" fill="#ff2347" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><circle cx="64" cy="64" r="43" fill="#4a0520"/>`;
  }
  const [rim, face] = kind === "good" ? ["#ffc928", "#1f6b3a"] : ["#38d9ff", "#2b1a78"];
  return `<circle cx="64" cy="64" r="60" fill="${rim}" stroke="${INK}" stroke-width="4"/><circle cx="64" cy="64" r="48" fill="${face}"/><path d="M22 50a46 46 0 0 1 28-28" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="5" stroke-linecap="round"/>`;
}

export function iconSvg(id: ItemId): string {
  // The art is drawn twice: once fat and dark for the outline, once for real.
  const art = ART[id];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="256" height="256">${badge(ITEMS[id].kind)}<g stroke-linecap="round" stroke-linejoin="round"><g stroke="${INK}" stroke-width="7">${art}</g>${art}</g></svg>`;
}

export const iconUrl = (id: ItemId) => `data:image/svg+xml,${encodeURIComponent(iconSvg(id))}`;
