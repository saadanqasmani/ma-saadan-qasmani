import type { ItemKind } from "@/lib/play/run";

/*
 * The power-up icons, drawn once as SVG and used twice: on the buttons, and
 * painted onto the discs floating over the street. Same picture in both
 * places, and the same on every phone, which emoji never are.
 */

const I = "#12051f";
const wrap = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="256" height="256"><g stroke="${I}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="none">${body}</g></svg>`;

const RAW: Record<ItemKind | "bowl" | "pot" | "turbo", string> = {
  coffee: `
    <path d="M22 16c-4-5 4-6 0-12M32 15c-4-5 4-6 0-12M42 16c-4-5 4-6 0-12" stroke="#fff" stroke-width="3.5"/>
    <ellipse cx="32" cy="53" rx="25" ry="6" fill="#e9b949"/>
    <path d="M45 27h5a7 7 0 0 1 0 15h-6" stroke="${I}" stroke-width="7"/><path d="M45 27h5a7 7 0 0 1 0 15h-6" stroke="#e9b949" stroke-width="2.5"/>
    <path d="M13 22h34v14c0 10-7 16-17 16s-17-6-17-16z" fill="#fff8ec"/>
    <path d="M13.500 32h33v5c-1 2-1.500 3-2 4h-29c-1-2-2-4-2-6z" fill="#1f7fc4" stroke="none"/>
    <path d="M18 36.500l3-3 3 3-3 3zM27 36.500l3-3 3 3-3 3zM36 36.500l3-3 3 3-3 3z" fill="#ffe14d" stroke="none"/>
    <ellipse cx="30" cy="22" rx="17" ry="5" fill="#5a2d14"/>`,
  nazar: `
    <circle cx="32" cy="34" r="25" fill="#1440c8"/><circle cx="32" cy="35" r="16" fill="#fff"/>
    <circle cx="32" cy="35" r="10.500" fill="#4db8ff"/><circle cx="32" cy="35" r="5" fill="${I}" stroke="none"/>
    <path d="M15 24c3-6 8-9 13-10" stroke="#9fc4ff" stroke-width="4"/><circle cx="32" cy="7" r="4" fill="#ffe14d"/>`,
  carpet: `
    <path d="M4 40c9-11 17 5 28-5s18-9 28-7l-6 17c-9-3-15 0-24 7S15 45 7 54z" fill="#d42045"/>
    <path d="M11 42c7-5 13 5 22-3s14-8 20-7l-2 7c-7-1-12 1-20 7s-14 0-19 3z" fill="#ffc93d" stroke-width="2"/>
    <path d="M28 41l5-4 4 2-5 5z" fill="#1f7fc4" stroke-width="2"/>
    <path d="M7 54l-3 4M10 52l-2 5M54 45l4 4M57 37l5 2" stroke="#ffc93d"/>
    <path d="M14 22h16M8 14h12M36 17h12" stroke="#fff" stroke-width="3.500"/>`,
  beer: `
    <path d="M44 25h7a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5h-7" stroke="${I}" stroke-width="9"/><path d="M44 25h7a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5h-7" stroke="#dcecf5" stroke-width="3.500"/>
    <path d="M12 18h33v36a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5z" fill="#ffb31a"/>
    <path d="M20 28v22M28.500 28v22M37 28v22" stroke="#ffe28a" stroke-width="4"/>
    <path d="M10 22c-5-7 2-14 8-11 3-8 15-8 18 0 8-3 14 5 9 11-3 4-6 1-9 1-1 6-7 6-8 0-6 3-13 3-18-1z" fill="#fff"/>`,
  joint: `
    <path d="M44 22c-7-5 4-9-2-17M53 20c-5-5 4-7 0-13" stroke="#b9f77a" stroke-width="4"/>
    <path d="M6 52l36-27 7 9-39 23c-4 2-7-2-4-5z" fill="#fff8ec"/>
    <path d="M6 52l9-7 6 6-11 6c-4 2-7-2-4-5z" fill="#d9a066"/>
    <path d="M40 26.500l2-1.500 7 9-2.500 1.500z" fill="#777"/><path d="M42 25l6-4 6 8-5 5z" fill="#ff5a1f"/>
    <path d="M24 26c-2-5-1-9 0-13 1 4 2 8 0 13zM24 26c-5-1-8-4-10-7 5 1 8 3 10 7zM24 26c5-1 8-4 10-7-5 1-8 3-10 7zM24 26c-4 1-7 1-10-1 4-1 7-1 10 1zM24 26c4 1 7 1 10-1-4-1-7-1-10 1z" fill="#3cc452" stroke-width="2"/>`,
  cat: `
    <path d="M50 52c10 0 11-12 5-16" stroke="${I}" stroke-width="9"/><path d="M50 52c10 0 11-12 5-16" stroke="#ff9d3b" stroke-width="4"/>
    <path d="M16 58c-2-14 4-22 16-22s20 8 18 22z" fill="#ff9d3b"/>
    <path d="M12 10l11 7h16l11-7 1 18c0 9-8 15-20 15S11 37 11 28z" fill="#ff9d3b"/>
    <path d="M15 15l5 4M47 15l-5 4" stroke="#ffc9d9" stroke-width="4"/>
    <path d="M31 17v7M26 18v4M36 18v4" stroke="#c4600f"/>
    <ellipse cx="22.500" cy="28" rx="3.500" ry="4.500" fill="#b9f77a"/><ellipse cx="39.500" cy="28" rx="3.500" ry="4.500" fill="#b9f77a"/>
    <path d="M22.500 26v4M39.500 26v4" stroke-width="2.500"/><path d="M29 33h4l-2 2.500zM31 36c-1 3-4 3-5 1M31 36c1 3 4 3 5 1" fill="#ff3d9a" stroke-width="2"/>
    <path d="M24 52v6M38 52v6"/>`,
  syrup: `
    <path d="M32 8l25 15-25 15L7 23z" fill="#e8a33a"/><path d="M7 23v10l25 15 25-15V23L32 38z" fill="#b8701c"/>
    <path d="M7 28l25 15 25-15" stroke-width="2"/><path d="M22 23l10-6 10 6-10 6z" fill="#5fc23c"/>
    <path d="M12 26c0 0-1 22 3 22s2-17 3-18M44 30c0 0-1 28 4 28s3-24 3-32M30 38c0 0-1 13 2 13s2-6 2-13" fill="#ffcf3d" stroke-width="2.500"/>`,
  chilli: `
    <path d="M42 16c10 6 11 22 0 33S13 60 7 52c12 2 20-3 23-13 2-9 2-20 12-23z" fill="#f0241c"/>
    <path d="M42 24c4 8 0 17-7 22" stroke="#ff9c85" stroke-width="4"/>
    <path d="M33 21c1-7 10-9 16-3l1 7c-5-3-11-4-17-4z" fill="#3cc452"/><path d="M44 15c0-5 3-8 8-9" stroke="${I}" stroke-width="7"/><path d="M44 15c0-5 3-8 8-9" stroke="#3cc452" stroke-width="3"/>
    <path d="M14 34c-7-7 2-10-1-17 7 3 10 10 6 17z" fill="#ffb31a"/>`,
  raki: `
    <path d="M18 6h28l-3 48a5 5 0 0 1-5 5H26a5 5 0 0 1-5-5z" fill="#dff1ff"/>
    <path d="M19.500 24h25l-2 30a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4z" fill="#fff"/>
    <path d="M26 29l8-3 3 8-8 3zM30 42l7 2-2 7-7-2z" fill="#cfe6f5" stroke-width="2"/>
    <path d="M7 14c4 3 4 7 0 10M57 14c-4 3-4 7 0 10M6 34c4 3 4 7 0 10M58 34c-4 3-4 7 0 10" stroke="#ff5e5b" stroke-width="3.500"/>`,
  soap: `
    <path d="M7 36l12-12h34l5 6v14L46 56H12l-5-6z" fill="#ff9ecb"/><path d="M7 36h38l13-6M45 36l1 20" stroke-width="2.500"/>
    <path d="M16 45h20" stroke="#fff" stroke-width="4"/>
    <circle cx="20" cy="14" r="8" fill="#dff6ff"/><circle cx="38" cy="11" r="5.500" fill="#dff6ff"/><circle cx="51" cy="17" r="4" fill="#dff6ff"/>
    <path d="M17 11l2-1M36.500 9l1-.5" stroke="#fff" stroke-width="3"/>`,
  nargile: `
    <path d="M36 28c20-8 24 10 14 16s-2 14 8 11" stroke="${I}" stroke-width="7"/><path d="M36 28c20-8 24 10 14 16s-2 14 8 11" stroke="#d42045" stroke-width="3"/>
    <path d="M22 34h16c-1 6 9 10 6 20-1 4-4 5-7 5H23c-3 0-6-1-7-5-3-10 7-14 6-20z" fill="#19a3a8"/>
    <path d="M17 49h27" stroke="#ffe14d" stroke-width="4"/><path d="M27 18h6v16h-6z" fill="#e9b949"/>
    <path d="M21 13h18l-3 7H24z" fill="#b5502a"/><path d="M24 13c0-6 12-6 12 0z" fill="#ff5a1f"/>
    <path d="M12 12c-5-3 3-5-1-9M48 12c-5-3 3-5-1-9" stroke="#c9c9d6" stroke-width="4"/>`,
  bowl: `
    <path d="M10 33c0-14 9-22 22-22s22 8 22 22z" fill="#ffd24a"/>
    <path d="M17 26l5-3M27 18l5 2M38 19l3 4M23 31l5-2M35 28l5 2M46 27l-3 3" stroke="#fff6d6" stroke-width="3.500"/>
    <path d="M30 23c3-4 9-2 8 3s-9 5-10 1z" fill="#c4642a" stroke-width="2"/><circle cx="20" cy="29" r="2.500" fill="#3cc452" stroke-width="2"/><circle cx="46" cy="24" r="2.500" fill="#f0241c" stroke-width="2"/>
    <path d="M6 33h52c0 12-8 22-18 24H24C14 55 6 45 6 33z" fill="#1f7fc4"/><path d="M12 42h40" stroke="#fff" stroke-width="3" stroke-dasharray="4 6"/>`,
  pot: `
    <path d="M20 9c-4-4 3-4 0-8M32 9c-4-4 3-4 0-8M44 9c-4-4 3-4 0-8" stroke="#fff" stroke-width="3"/>
    <path d="M4 28h9M51 28h9" stroke="${I}" stroke-width="8"/><path d="M4 28h9M51 28h9" stroke="#e08a4a" stroke-width="3"/>
    <path d="M12 20h40v26c0 8-8 13-20 13s-20-5-20-13z" fill="#c8622c"/><path d="M18 27v18" stroke="#f3a970" stroke-width="5"/>
    <path d="M12 21c5-10 35-10 40 0z" fill="#ffd24a"/>
    <path d="M24 35l6 4M42 35l-6 4" stroke-width="4"/><path d="M25 50c4-6 12-6 16 0" stroke-width="3.500"/>`,
  turbo: `<path d="M36 3L11 36h16l-6 25 31-37H34z" fill="#ffe14d"/><path d="M33 13L20 31" stroke="#fff" stroke-width="4"/>`,
};

export type IconName = keyof typeof RAW;

const cache = new Map<IconName, string>();
export function iconUrl(name: IconName): string {
  let url = cache.get(name);
  if (!url) {
    url = `data:image/svg+xml;utf8,${encodeURIComponent(wrap(RAW[name]))}`;
    cache.set(name, url);
  }
  return url;
}

export const GROUP_COLOR = { good: "#5dff6b", throw: "#ffd23d", bad: "#ff3b4e" } as const;
