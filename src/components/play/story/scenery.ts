import * as THREE from "three";
import type { Level, Plat, SceneId } from "@/lib/play/story/levels";
import { rng } from "@/lib/play/race/sim";
import { cobbles, garlandShape, HOUSE, houseShape, Shape, skylineShape } from "../race/models";
import { wet, type Mirror } from "../race/post";
import { Pool } from "../race/world";
import type { Story } from "./engine";

/*
 * Seven places, each with a sky, a light and a floor of its own. All of it is
 * modelled here out of small shapes melted together by the stretch of road
 * they stand on, so what is behind you or ahead of you costs nothing.
 */

/** Everything that can be stood on is a step back from where people walk, so nobody walks through it. */
export const DECK = -1.05;
const DEEP = 1.6;

type RGB = [number, number, number];
export type Air = {
  low: RGB; mid: RGB; high: RGB;
  sun: RGB; sunC: RGB; size: number;
  cloud: RGB; clouds: number; stars: number;
  fog: number; near: number; far: number;
  hemi: [number, number, number]; key: [number, number]; light: [number, number, RGB];
  env: number;
  mist: [number, number, number, number];
  shafts: number;
  /** How far light spills, and how bright it has to be first. */
  bloom: [number, number];
  /** What feet kick up. */
  dust: number;
  mirror?: boolean;
};

export const AIRS: Record<SceneId, Air> = {
  home: { low: [0.03, 0.03, 0.1], mid: [0.03, 0.03, 0.12], high: [0.01, 0.01, 0.06], sun: [0.3, 0.45, -1], sunC: [0.8, 0.85, 1], size: 0.9972, cloud: [0.1, 0.1, 0.2], clouds: 0.3, stars: 1, fog: 0x0a0a1c, near: 30, far: 200, hemi: [0xffe0b8, 0x5a3a48, 1.4], key: [0xffd8a8, 3.2], light: [0xffa860, 2.2, [4, 7, 4]], env: 0.35, mist: [0x3a2a30, 0xffb060, 0, 1], bloom: [0.3, 1.1], shafts: 0, dust: 0x8a7a70 },
  street: { low: [1, 0.45, 0.18], mid: [0.8, 0.22, 0.4], high: [0.16, 0.07, 0.32], sun: [-0.24, 0.07, -1], sunC: [1, 0.7, 0.35], size: 0.9978, cloud: [0.9, 0.4, 0.38], clouds: 0.6, stars: 0.6, fog: 0xa0506a, near: 26, far: 260, hemi: [0xffd0c8, 0x8a5048, 1.35], key: [0xffe8d4, 4.2], light: [0xffa05a, 3, [-5, 10, 7]], env: 0.7, mist: [0x7a4468, 0xff9a50, 0.006, 1.1], bloom: [0.16, 1.7], shafts: 0.06, dust: 0xd9b9a8, mirror: true },
  jungle: { low: [0.5, 0.72, 0.6], mid: [0.2, 0.45, 0.42], high: [0.05, 0.18, 0.2], sun: [0.35, 0.4, -1], sunC: [0.9, 1, 0.6], size: 0.9988, cloud: [0.4, 0.6, 0.5], clouds: 0.5, stars: 0, fog: 0x5a9080, near: 8, far: 62, hemi: [0xb8ffd8, 0x2a4020, 1.1], key: [0xe8ffd0, 2.4], light: [0xfff0a0, 2.8, [6, 11, 5]], env: 0.7, mist: [0x8cc4a8, 0xe8ffa0, 0.05, 1.3], bloom: [0.3, 1.2], shafts: 0.22, dust: 0x7a8a5a },
  clock: { low: [0.95, 0.5, 0.15], mid: [0.55, 0.22, 0.12], high: [0.08, 0.06, 0.1], sun: [0, 0.25, -1], sunC: [1, 0.75, 0.35], size: 0.998, cloud: [0.4, 0.2, 0.1], clouds: 0.3, stars: 0, fog: 0x2a1c1c, near: 14, far: 90, hemi: [0xffdcb0, 0x3a4048, 1.3], key: [0xffe6c8, 4.2], light: [0xffb050, 3.2, [-4, 10, 6]], env: 0.55, mist: [0x6a4020, 0xffb050, 0.008, 2.2], bloom: [0.16, 1.7], shafts: 0.012, dust: 0xb09070 },
  desert: { low: [0.98, 0.86, 0.66], mid: [0.5, 0.72, 0.92], high: [0.12, 0.36, 0.75], sun: [0.4, 0.62, -1], sunC: [1, 0.95, 0.8], size: 0.9985, cloud: [1, 0.97, 0.92], clouds: 0.25, stars: 0, fog: 0xe8cfa0, near: 30, far: 240, hemi: [0xd8ecff, 0xd8a868, 1.35], key: [0xfff2dc, 2.5], light: [0xfff0d0, 3.6, [5, 12, 6]], env: 0.8, mist: [0xe8cfa0, 0xfff0c0, 0.006, 1.4], bloom: [0.1, 2], shafts: 0.02, dust: 0xe6c890 },
  roof: { low: [0.16, 0.1, 0.32], mid: [0.05, 0.06, 0.2], high: [0.015, 0.02, 0.08], sun: [-0.5, 0.3, -1], sunC: [0.3, 0.4, 0.7], size: 1.1, cloud: [0.14, 0.13, 0.26], clouds: 1, stars: 0, fog: 0x1a1838, near: 16, far: 190, hemi: [0x9ab0ff, 0x40204a, 0.95], key: [0xdde4ff, 2.5], light: [0xff7ac8, 2.6, [-6, 9, 5]], env: 0.75, mist: [0x3a3870, 0xff70c0, 0.012, 1.6], bloom: [0.34, 1.1], shafts: 0, dust: 0x9aa4d0, mirror: true },
  palace: { low: [1, 0.72, 0.5], mid: [0.95, 0.5, 0.62], high: [0.35, 0.32, 0.72], sun: [0.3, 0.12, -1], sunC: [1, 0.85, 0.6], size: 0.997, cloud: [1, 0.86, 0.8], clouds: 0.9, stars: 0.3, fog: 0xf0a8a0, near: 34, far: 260, hemi: [0xffe0e8, 0xb07880, 1.15], key: [0xfff0dc, 2.7], light: [0xffcf90, 3.1, [6, 10, 6]], env: 0.8, mist: [0xf0b8a8, 0xffd090, 0.008, 0.9], bloom: [0.12, 1.8], shafts: 0.05, dust: 0xfff0e0, mirror: true },
};

const v3 = (a: RGB) => `vec3(${a.map((n) => n.toFixed(3)).join(",")})`;
export const skyOf = (a: Air) => ({
  uniforms: { time: { value: 0 }, bolt: { value: 0 } },
  vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
  fragmentShader: `
    varying vec3 vP; uniform float time, bolt;
    float h(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p*=2.1; a*=.5; } return s; }
    void main(){
      float y = vP.y;
      vec3 c = mix(${v3(a.low)}, ${v3(a.mid)}, smoothstep(-.02,.22,y));
      c = mix(c, ${v3(a.high)}, smoothstep(.16,.7,y));
      vec3 sun = normalize(${v3(a.sun)}); float d = max(dot(vP, sun), 0.);
      c += ${v3(a.sunC)}*(pow(d, 18.)*.35 + smoothstep(${a.size.toFixed(4)},${(a.size + 0.0008).toFixed(4)},d)*2.2);
      vec2 q = vP.xz/(abs(y)+.14);
      float cl = smoothstep(.45,.85, fbm(q*1.3+vec2(time*.012,0.)))*${a.clouds.toFixed(2)};
      c = mix(c, ${v3(a.cloud)}, cl*.75*smoothstep(-.02,.12,y));
      vec2 g = floor(vP.xy*170.); c += step(.9965, h(g))*smoothstep(.1,.5,y)*(1.-cl)*${a.stars.toFixed(2)}*(.6+.4*sin(time*2.+h(g+3.)*40.));
      c += vec3(.5,.55,.8)*bolt*(.35+cl);
      gl_FragColor = vec4(min(c, vec3(1.9)), 1.);
    }`,
});

/* --- floors ---------------------------------------------------------------------------------- */

function floorArt(kind: SceneId): THREE.CanvasTexture {
  const S = 512, c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!, r = rng(kind.length * 97 + 5);
  const speck = (n: number, cols: string[], lo: number, hi: number, a = 0.35) => { for (let i = 0; i < n; i += 1) { g.globalAlpha = a * r(); g.fillStyle = cols[Math.floor(r() * cols.length)]; const s = lo + r() * (hi - lo); g.beginPath(); g.ellipse(r() * S, r() * S, s, s * (0.4 + r() * 0.6), r() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; };
  if (kind === "home" || kind === "clock") {
    const [a, b] = kind === "home" ? ["#8a5a36", "#6d4426"] : ["#5a4030", "#463024"];
    for (let i = 0; i < 8; i += 1) {
      for (let k = 0; k < 2; k += 1) {
        g.fillStyle = r() < 0.5 ? a : b; g.fillRect(k * 256 + (i % 2) * 128 - 128, i * 64, 256, 64); g.fillRect(k * 256 + (i % 2) * 128 + 128, i * 64, 256, 64);
      }
      g.fillStyle = "rgba(0,0,0,.5)"; g.fillRect(0, i * 64, S, 3); g.fillRect(((i % 2) * 128 + 128) % S, i * 64, 3, 64); g.fillRect(((i % 2) * 128 + 384) % S, i * 64, 3, 64);
      for (let k = 0; k < 26; k += 1) { g.globalAlpha = 0.12; g.fillStyle = "#1a0d06"; g.fillRect(r() * S, i * 64 + 6 + r() * 54, 30 + r() * 160, 1.6); g.globalAlpha = 1; }
    }
  } else if (kind === "jungle") { g.fillStyle = "#33451f"; g.fillRect(0, 0, S, S); speck(900, ["#22331a", "#4d6a2a", "#5d4a2c", "#6d8a3a", "#2a2416"], 3, 26, 0.5); speck(700, ["#a8b860", "#7a5a30", "#c8a050"], 1, 4, 0.8); }
  else if (kind === "desert") { g.fillStyle = "#dcb478"; g.fillRect(0, 0, S, S); for (let i = 0; i < 64; i += 1) { g.globalAlpha = 0.16; g.strokeStyle = i % 2 ? "#b88a50" : "#f4d8a4"; g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= S; x += 16) g.lineTo(x, i * 8 + Math.sin((x / S) * Math.PI * 4 + i * 0.35) * 6); g.stroke(); } g.globalAlpha = 1; speck(500, ["#a87a44", "#fbe6bc", "#8a6438"], 0.8, 3, 0.7); }
  else if (kind === "roof") { g.fillStyle = "#4a4c62"; g.fillRect(0, 0, S, S); speck(1100, ["#33354a", "#62657e", "#2a2c3e"], 2, 20, 0.3); g.fillStyle = "#26283a"; for (const p of [0, 256]) { g.fillRect(p, 0, 5, S); g.fillRect(0, p, S, 5); } }
  else {
    for (let i = 0; i < 4; i += 1) for (let k = 0; k < 4; k += 1) { g.fillStyle = (i + k) % 2 ? "#f3e2d8" : "#c98f8a"; g.fillRect(i * 128, k * 128, 128, 128); g.fillStyle = "#e2b45a"; g.beginPath(); g.moveTo(i * 128, k * 128 - 14); g.lineTo(i * 128 + 14, k * 128); g.lineTo(i * 128, k * 128 + 14); g.lineTo(i * 128 - 14, k * 128); g.fill(); }
    for (let i = 0; i < 40; i += 1) { g.globalAlpha = 0.16; g.strokeStyle = "#8a5a60"; g.lineWidth = 1.5; g.beginPath(); let x = r() * S, y = r() * S; g.moveTo(x, y); for (let k = 0; k < 6; k += 1) { x += (r() - 0.4) * 60; y += (r() - 0.4) * 60; g.lineTo(x, y); } g.stroke(); } g.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/* --- what they climb on --------------------------------------------------------------------- */

const DARK = 0x4a2c1a, IRON = 0x2a2c36, BRASS = 0xd9a441;

/** The top is at zero, the rest hangs below it. `y` is how far down the ground is. */
function deck(s: Shape, p: Plat, X: number, Z: number, seed: number) {
  const { w, y, kind } = p, top = y;
  const r = rng(seed * 31 + 7);
  const post = (x: number, z: number, c: number, t = 0.07) => s.cyl(t, t * 1.2, y, X + x, y / 2, Z + z, c, { seg: 8 });
  switch (kind) {
    case "crate": {
      const n = Math.max(1, Math.round(y / 1.3));
      for (let k = 0; k < n; k += 1) {
        const h = y / n, cy = h * (k + 0.5), ww = w * (1 - k * 0.06), sh = (k % 2 ? 1 : -1) * 0.05;
        s.box(ww - 0.06, h - 0.05, DEEP - 0.1, X + sh, cy, Z, 0xa8713c, { r: 0.03 });
        for (const e of [-1, 1]) s.box(ww, 0.13, 0.05, X + sh, cy + e * (h / 2 - 0.08), Z + DEEP / 2 - 0.03, 0x7a4a24, { r: 0 }).box(0.13, h, 0.05, X + sh + e * (ww / 2 - 0.07), cy, Z + DEEP / 2 - 0.02, 0x7a4a24, { r: 0 });
        s.box(Math.hypot(ww, h) * 0.86, 0.12, 0.04, X + sh, cy, Z + DEEP / 2 - 0.03, 0x8a5730, { r: 0, rz: Math.atan2(h, ww) });
      }
      break;
    }
    case "awning": {
      const c = [0xe23b3b, 0x2b7a6b, 0x3a63c9, 0xff8a3d][seed % 4], n = Math.round(w / 0.5);
      s.box(w, 0.1, DEEP, X, top - 0.05, Z, DARK, { r: 0.02 });
      for (let i = 0; i < n; i += 1) { const x = X - w / 2 + (i + 0.5) * (w / n); s.box(w / n, 0.05, DEEP + 0.16, x, top - 0.01, Z, i % 2 ? 0xfff4e0 : c, { r: 0 }).cyl(w / n / 2, w / n / 2, 0.05, x, top - 0.26, Z + DEEP / 2 + 0.07, i % 2 ? 0xfff4e0 : c, { rx: Math.PI / 2, seg: 10 }).box(w / n, 0.26, 0.05, x, top - 0.13, Z + DEEP / 2 + 0.07, i % 2 ? 0xfff4e0 : c, { r: 0 }); }
      for (const e of [-1, 1]) post(e * (w / 2 - 0.12), DEEP / 2 - 0.1, IRON, 0.045);
      // What they are selling.
      s.box(w - 0.7, 0.8, 0.8, X, 0.4, Z - 0.35, 0x7a4a24, { r: 0.03 });
      for (let i = 0; i < w * 4; i += 1) s.ball(0.1 + r() * 0.04, X - (w - 1) / 2 + r() * (w - 1), 0.86, Z - 0.35 + (r() - 0.5) * 0.55, [0xff7a1a, 0xe23b3b, 0xffd23f, 0x6ac23a][Math.floor(((i / (w * 4)) * 4))], { seg: 8 });
      break;
    }
    case "balcony": {
      s.box(w, 0.16, DEEP, X, top - 0.08, Z, 0xeadfc8, { r: 0.03 });
      for (let i = 0; i <= w * 4; i += 1) s.box(0.035, 0.6, 0.035, X - w / 2 + 0.05 + i * ((w - 0.1) / (w * 4)), top + 0.3, Z - DEEP / 2 + 0.05, IRON, { r: 0 });
      s.box(w, 0.06, 0.06, X, top + 0.62, Z - DEEP / 2 + 0.05, IRON, { r: 0 });
      for (const e of [-1, 1]) s.box(0.12, 0.9, 0.12, X + e * (w / 2 - 0.3), top - 0.5, Z - 0.3, DARK, { rx: 0.7, r: 0 }).cyl(0.18, 0.13, 0.26, X + e * (w / 2 - 0.35), top + 0.13, Z - 0.55, 0xb5562f, { seg: 10 }).ball(0.24, X + e * (w / 2 - 0.35), top + 0.42, Z - 0.55, 0x4fa64a, { seg: 7 }).ball(0.08, X + e * (w / 2 - 0.35) + 0.1, top + 0.58, Z - 0.42, 0xff4f7a, { seg: 6, glow: 0.3 });
      // Somebody's washing.
      s.box(w + 1.4, 0.02, 0.02, X, top - 0.55, Z + DEEP / 2, 0xddd0c0, { r: 0 });
      for (let i = 0; i < 4; i += 1) s.box(0.42, 0.5 + r() * 0.2, 0.02, X - w / 2 + 0.4 + i * (w / 4.2), top - 0.85, Z + DEEP / 2, [0xffffff, 0x4ab8ff, 0xffd23f, 0xff6fb0][i], { r: 0, rz: (r() - 0.5) * 0.1 });
      break;
    }
    case "cart": {
      s.box(w, 0.12, DEEP, X, top - 0.06, Z, 0xc23b3b, { r: 0.03 }).box(w - 0.2, 0.7, DEEP - 0.3, X, top - 0.55, Z, 0xffc12e, { r: 0.04 }).box(w - 0.18, 0.12, DEEP - 0.28, X, top - 0.55, Z, 0xc23b3b, { r: 0 });
      for (const e of [-1, 1]) { s.ring(0.36, 0.05, X + e * (w / 2 - 0.5), 0.38, Z + DEEP / 2 - 0.05, DARK, { seg: 24 }).cyl(0.06, 0.06, 0.1, X + e * (w / 2 - 0.5), 0.38, Z + DEEP / 2 - 0.03, BRASS, { rx: Math.PI / 2, glow: -0.6 }); for (let k = 0; k < 4; k += 1) s.box(0.7, 0.04, 0.03, X + e * (w / 2 - 0.5), 0.38, Z + DEEP / 2 - 0.05, DARK, { r: 0, rz: (k * Math.PI) / 4 }); }
      for (let i = 0; i < 7; i += 1) s.ring(0.12, 0.045, X - w / 2 + 0.45 + i * ((w - 0.9) / 6), top - 0.42, Z + DEEP / 2 - 0.12, 0xc97a2e, { seg: 14 });
      break;
    }
    case "log": {
      const R = y / 2;
      s.cyl(R, R * 1.05, w + 0.3, X, R, Z, 0x5d4028, { rz: Math.PI / 2, seg: 14 });
      for (const e of [-1, 1]) for (const k of [0.92, 0.62, 0.34]) s.cyl(R * k, R * k, 0.03 + (1 - k) * 0.05, X + e * (w / 2 + 0.16), R, Z, k > 0.8 ? 0x8a6238 : k > 0.5 ? 0xb58a52 : 0x8a6238, { rz: Math.PI / 2, seg: 14 });
      for (let i = 0; i < 9; i += 1) s.ball(0.2 + r() * 0.24, X - w / 2 + r() * w, y - 0.1, Z - 0.4 + r() * 0.8, 0x5c8a2e, { sy: 0.3, seg: 7 });
      for (let i = 0; i < 4; i += 1) { const x = X - w / 2 + r() * w; s.cyl(0.02, 0.03, 0.14, x, R + 0.25, Z + R * 0.96, 0xeadfc8, { rx: 1 }).ball(0.09, x, R + 0.33, Z + R + 0.06, 0xff8a3d, { sy: 0.5, seg: 8, glow: 0.8 }); }
      break;
    }
    case "branch": {
      // Out of the tree behind, towards you, then along.
      s.lock([[X - w / 2 - 1.2, y - 0.9, Z - 2.6], [X - w / 2 - 0.1, y - 0.36, Z - 0.7], [X, y - 0.2, Z], [X + w / 2 + 0.5, y - 0.12, Z + 0.1]], 0.27, 0x5a4028, { seg: 18 });
      for (let i = 0; i < w * 2.2; i += 1) s.box(w / (w * 2.2) - 0.04, 0.1, DEEP - r() * 0.3, X - w / 2 + (i + 0.5) / 2.2, top - 0.05, Z, i % 2 ? 0x8a6238 : 0x7a5430, { r: 0.02, ry: (r() - 0.5) * 0.1 });
      for (let i = 0; i < 12; i += 1) s.ball(0.24 + r() * 0.2, X - w / 2 - 0.3 + r() * (w + 0.8), top - 0.35 - r() * 0.3, Z - 0.7 + r() * 1.3, [0x3f7a2c, 0x5c9a34, 0x2e6426][i % 3], { sy: 0.5, seg: 6 });
      for (let i = 0; i < 4; i += 1) { const x = X - w / 2 + r() * w, h = 0.6 + r() * 1.1; s.lock([[x, top - 0.1, Z + 0.7], [x + 0.06, top - h * 0.5, Z + 0.74], [x - 0.04, top - h, Z + 0.7]], 0.025, 0x4a7a2e, { seg: 5 }); }
      break;
    }
    case "hut": {
      for (let i = 0; i < w * 3; i += 1) s.box(0.31, 0.1, DEEP, X - w / 2 + (i + 0.5) / 3, top - 0.05, Z, i % 2 ? 0x9a7040 : 0x86602f, { r: 0.02 });
      for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) for (const z of [-DEEP / 2 + 0.1, DEEP / 2 - 0.12]) post(x, z, 0x6a4a28, 0.08);
      s.box(w - 0.4, 0.1, 0.08, X, y * 0.5, Z - DEEP / 2 + 0.1, 0x6a4a28, { rz: 0.5, r: 0 });
      for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) s.cyl(0.06, 0.06, 2.6, X + x, top + 1.3, Z - DEEP / 2 + 0.1, 0x6a4a28, { seg: 7 });
      s.cyl(0.05, w * 0.72, 1.3, X, top + 3.2, Z - 0.4, 0xb89448, { seg: 9, sz: 0.62 }).cyl(w * 0.72, w * 0.78, 0.16, X, top + 2.55, Z - 0.4, 0x9a7836, { seg: 9, sz: 0.62 });
      s.ball(0.13, X, top + 2.2, Z - 0.3, 0xffb040, { glow: 3, seg: 10 }).cyl(0.01, 0.01, 0.4, X, top + 2.45, Z - 0.3, DARK);
      break;
    }
    case "gear": {
      const R = w / 2, n = Math.round(R * 11);
      s.cyl(R, R, 0.24, X, top - 0.12, Z, 0xc08a34, { seg: 40, sz: 0.58, glow: -0.65 }).cyl(R * 0.8, R * 0.8, 0.03, X, top + 0.0, Z, 0x8a5a24, { seg: 36, sz: 0.58, glow: -0.4 });
      for (let i = 0; i < n; i += 1) { const a = (i / n) * Math.PI * 2; s.box(0.16, 0.22, 0.14, X + Math.cos(a) * (R + 0.05), top - 0.12, Z + Math.sin(a) * (R + 0.05) * 0.58, BRASS, { ry: -a, r: 0.02, glow: -0.65 }); }
      s.cyl(0.16, 0.2, y - 0.2, X, (y - 0.2) / 2, Z - 0.2, 0x4a4c58, { glow: -0.6 }).cyl(0.36, 0.42, 0.16, X, 0.08, Z - 0.2, BRASS, { glow: -0.6 }).cyl(0.26, 0.26, 0.12, X, top - 0.32, Z - 0.2, BRASS, { glow: -0.6 });
      break;
    }
    case "beam": {
      s.box(w, 0.3, DEEP * 0.8, X, top - 0.15, Z, 0x6a4226, { r: 0.03 }).box(w + 0.04, 0.06, DEEP * 0.82, X, top - 0.02, Z, 0x8a5a34, { r: 0 });
      for (const e of [-1, 1]) { s.box(0.2, 0.36, DEEP * 0.86, X + e * (w / 2 - 0.3), top - 0.16, Z, 0x34363f, { r: 0.02, glow: -0.6 }); for (let k = 0; k < 14; k += 1) s.ring(0.06, 0.018, X + e * (w / 2 - 0.3), top + 0.1 + k * 0.42, Z - 0.5, 0x5a5c68, { seg: 8, ry: k % 2 ? 0 : Math.PI / 2, glow: -0.7, sy: 1.8 }); }
      break;
    }
    case "tower": {
      for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) for (const z of [-DEEP / 2 + 0.1, DEEP / 2 - 0.1]) post(x, z, 0x7a5a34, 0.09);
      for (let k = 0; k < 2; k += 1) for (const e of [-1, 1]) s.box(Math.hypot(w - 0.3, y / 2), 0.09, 0.06, X, (y / 2) * (k + 0.5), Z - DEEP / 2 + 0.1, 0x6a4c2a, { r: 0, rz: e * Math.atan2(y / 2, w - 0.3) });
      s.box(w, 0.14, DEEP, X, top - 0.07, Z, 0x8f6c40, { r: 0.02 });
      for (let i = 0; i < w * 2; i += 1) s.cap(0.13, 0.28, X - w / 2 + 0.28 + i * 0.48, top + 0.13, Z - DEEP / 2 + 0.15, i % 2 ? 0xb89a68 : 0xa88a58, { rz: Math.PI / 2, seg: 7 });
      for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) s.cyl(0.05, 0.05, 2.5, X + x, top + 1.25, Z - DEEP / 2 + 0.1, 0x7a5a34, { seg: 6 });
      s.box(w + 0.5, 0.08, DEEP + 0.1, X, top + 2.6, Z - 0.2, 0x5a6a3a, { rx: 0.1, r: 0 }).cyl(0.2, 0.12, 0.3, X + w / 2 - 0.3, top + 2.35, Z + 0.3, IRON, { rx: 1.2 }).ball(0.14, X + w / 2 - 0.3, top + 2.3, Z + 0.44, 0xfff0c0, { glow: 2.4, seg: 9 });
      break;
    }
    case "sand": {
      const rows = 4;
      for (let k = 0; k < rows; k += 1) { const n = Math.round((w - k * 0.2) / 0.52); for (let i = 0; i < n; i += 1) for (const z of [-0.45, 0.05, 0.55]) s.cap(0.165, 0.24, X - (n - 1) * 0.26 + i * 0.52 + (k % 2) * 0.12, 0.165 + k * 0.31, Z + z, [0xc0a070, 0xb09060, 0xcbb080][(i + k) % 3], { rz: Math.PI / 2, seg: 7, sz: 1.35 }); }
      break;
    }
    case "jeep": {
      const G = 0x5a6a34, x = X;
      s.box(w, 0.6, DEEP, x, 0.85, Z, G, { r: 0.1 }).box(w * 0.5, 0.62, DEEP - 0.12, x + 0.15, 1.38, Z, G, { r: 0.08 }).box(w * 0.46, 0.4, DEEP - 0.08, x + 0.15, 1.38, Z, 0x26343a, { r: 0.04, glow: -0.8 }).box(w * 0.56, 0.08, DEEP, x + 0.15, 1.66, Z, 0x4a5a2a, { r: 0.03 });
      for (const e of [-1, 1]) { s.cyl(0.42, 0.42, 0.26, x + e * (w / 2 - 0.62), 0.42, Z + DEEP / 2 - 0.04, 0x17181c, { rx: Math.PI / 2, seg: 20 }).cyl(0.2, 0.2, 0.28, x + e * (w / 2 - 0.62), 0.42, Z + DEEP / 2 - 0.02, 0x8a8c80, { rx: Math.PI / 2, glow: -0.4 }); }
      s.ball(0.11, x - w / 2 - 0.02, 0.95, Z + 0.5, 0xfff0c0, { glow: 2, seg: 8 }).box(0.1, 0.24, DEEP, x - w / 2 - 0.05, 0.58, Z, 0x26282c, { r: 0.02 }).cyl(0.42, 0.42, 0.2, x + w / 2 + 0.06, 1.05, Z, 0x17181c, { rz: Math.PI / 2, seg: 18 }).cyl(0.012, 0.012, 1.6, x + 0.9, 2.4, Z - 0.6, IRON).box(0.42, 0.26, 0.01, x + 1.12, 3.05, Z - 0.6, 0xffffff, { r: 0 });
      s.box(0.5, 0.5, 0.02, x - w / 2 + 0.8, 0.9, Z + DEEP / 2 + 0.01, 0xe8e4d0, { r: 0, rz: Math.PI / 4, sx: 0.55, sy: 0.55 });
      break;
    }
    case "unit": {
      s.box(w, y - 0.08, DEEP, X, (y - 0.08) / 2 + 0.04, Z, 0x8a90a8, { r: 0.05 }).box(w + 0.06, 0.08, DEEP + 0.06, X, top - 0.04, Z, 0x6a7088, { r: 0.02 });
      const n = Math.max(1, Math.round(w / 1.3));
      for (let i = 0; i < n; i += 1) { const x = X + (i - (n - 1) / 2) * (w / n); s.ring(0.46, 0.05, x, y / 2, Z + DEEP / 2 + 0.01, 0x3a3e52, { seg: 24 }).cyl(0.42, 0.42, 0.02, x, y / 2, Z + DEEP / 2 + 0.005, 0x181a28, { rx: Math.PI / 2, seg: 20 }); for (let k = 0; k < 3; k += 1) s.box(0.8, 0.11, 0.03, x, y / 2, Z + DEEP / 2 + 0.03, 0x5a6078, { rz: (k * Math.PI) / 3 + i, r: 0 }); }
      break;
    }
    case "sign": {
      const c = [0xff3d9a, 0x2de2e6, 0xffc12e, 0x9a6cff][seed % 4];
      s.box(w, 0.12, DEEP * 0.8, X, top - 0.06, Z, IRON, { r: 0.02 }).box(w - 0.2, 0.85, 0.16, X, top - 0.62, Z + 0.3, 0x12101f, { r: 0.04 });
      for (const e of [-1, 1]) s.box(w - 0.24, 0.05, 0.05, X, top - 0.62 + e * 0.38, Z + 0.4, c, { r: 0, glow: 3 }).box(0.05, 0.8, 0.05, X + e * (w / 2 - 0.13), top - 0.62, Z + 0.4, c, { r: 0, glow: 3 });
      for (const e of [-1, 1]) post(e * (w / 2 - 0.3), -0.3, IRON, 0.06);
      break;
    }
    case "tank": {
      const R = w / 2;
      s.cyl(R, R, 1.7, X, top - 0.85, Z, 0x8a5a44, { seg: 22, sz: 0.6 });
      for (const k of [0.2, 0.85, 1.5]) s.cyl(R + 0.03, R + 0.03, 0.07, X, top - k, Z, IRON, { seg: 22, sz: 0.6 });
      for (const [x, z] of [[-0.8, 0.4], [0.8, 0.4], [-0.8, -0.4], [0.8, -0.4]]) s.box(0.12, y - 1.7, 0.12, X + x * R, (y - 1.7) / 2, Z + z, IRON, { r: 0 });
      s.box(w * 0.95, 0.07, 0.06, X, (y - 1.7) / 2, Z + 0.42, IRON, { r: 0, rz: 0.8 }).box(w * 0.95, 0.07, 0.06, X, (y - 1.7) / 2, Z + 0.42, IRON, { r: 0, rz: -0.8 });
      break;
    }
    case "stone": {
      s.box(w, y - 0.1, DEEP, X, (y - 0.1) / 2, Z, 0xf0dcd0, { r: 0.05 }).box(w + 0.16, 0.14, DEEP + 0.12, X, top - 0.07, Z, 0xfff4ea, { r: 0.04 }).box(w + 0.12, 0.16, DEEP + 0.1, X, 0.08, Z, 0xd8b8b0, { r: 0.03 });
      for (let i = 0; i < 3; i += 1) s.box(w / 3 - 0.24, y * 0.5, 0.03, X + (i - 1) * (w / 3), y * 0.48, Z + DEEP / 2 + 0.01, 0xd9a0a0, { r: 0 }).ball(0.13, X + (i - 1) * (w / 3), y * 0.48, Z + DEEP / 2 + 0.03, BRASS, { sz: 0.4, glow: -0.7, seg: 10 });
      break;
    }
    case "arch": {
      s.box(w, 0.26, DEEP, X, top - 0.13, Z, 0xfff4ea, { r: 0.04 }).box(w - 0.1, 0.1, DEEP - 0.1, X, top - 0.32, Z, BRASS, { r: 0.02, glow: -0.6 });
      for (const e of [-1, 1]) for (const z of [-0.45, 0.45]) s.cyl(0.13, 0.15, y - 0.5, X + e * (w / 2 - 0.25), (y - 0.5) / 2, Z + z, 0xf6e4da, { seg: 14 }).cyl(0.2, 0.14, 0.2, X + e * (w / 2 - 0.25), y - 0.5, Z + z, BRASS, { glow: -0.6, seg: 12 }).cyl(0.2, 0.22, 0.14, X + e * (w / 2 - 0.25), 0.07, Z + z, 0xe0c0b4, { seg: 12 });
      s.ring((w - 0.5) / 2, 0.06, X, y - 0.42 - (w - 0.5) / 5, Z + 0.45, 0xf6e4da, { arc: Math.PI, sy: 0.4, seg: 22 });
      break;
    }
  }
}

/* --- the places --------------------------------------------------------------------------------- */

type Turning = { m: THREE.Object3D; v: number };

export class Scenery {
  readonly air: Air;
  readonly sky: THREE.Mesh;
  /** Not to be seen in the mirror. */
  readonly flat: THREE.Object3D[] = [];
  private uniforms: { time: { value: number }; bolt: { value: number } };
  private chunks = new Map<number, Shape>();
  private turning: Turning[] = [];
  private swings: THREE.Mesh[] = [];
  private far: THREE.Object3D[] = [];
  private motes: Pool | null = null;
  private moteAt: { x: number; y: number; z: number; v: number; s: number }[] = [];
  private bolt = 0;
  private nextBolt = 5;
  private screen: THREE.MeshBasicMaterial | null = null;
  private white = new THREE.Color();
  /** Set when lightning strikes, for whoever makes the noise. */
  struck = false;

  constructor(private scene: THREE.Scene, private paint: THREE.Material, private level: Level, private mirror: Mirror, private trash: { dispose(): void }[]) {
    const a = this.air = AIRS[level.scene];
    const src = skyOf(a);
    this.uniforms = src.uniforms;
    const mat = new THREE.ShaderMaterial({ ...src, side: THREE.BackSide, depthWrite: false, fog: false });
    const geo = new THREE.SphereGeometry(500, 32, 20);
    trash.push(mat, geo);
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.floor();
    level.plats.forEach((p, i) => deck(this.at(p.x), p, p.x, DECK, i + level.long));
    for (const l of level.ladders) {
      const s = this.at(l.x), h = l.y1 - l.y0 + 0.5, z = DECK + DEEP / 2 + 0.08;
      const c = level.scene === "roof" || level.scene === "clock" ? 0x9aa0b4 : level.scene === "palace" ? BRASS : 0xb98a4e, g = c === 0xb98a4e ? 0 : -0.7;
      for (const e of [-0.27, 0.27]) s.box(0.07, h, 0.07, l.x + e, l.y0 + h / 2, z, c, { r: 0.015, glow: g });
      for (let y = l.y0 + 0.25; y < l.y1 + 0.35; y += 0.34) s.cyl(0.028, 0.028, 0.54, l.x, y, z, c, { rz: Math.PI / 2, seg: 7, glow: g });
    }
    this[level.scene]();
    if (level.pleeboo !== undefined) this.studio(level.pleeboo);
    for (const s of this.chunks.values()) this.add(s.done(), true);
    this.chunks.clear();
    this.hang();
  }

  private at(x: number, soft = true) {
    const k = Math.floor(x / 16) * 2 + (soft ? 0 : 1);
    let s = this.chunks.get(k);
    if (!s) this.chunks.set(k, (s = new Shape(soft)));
    return s;
  }
  private add(geo: THREE.BufferGeometry, shadow = false, mat: THREE.Material = this.paint) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = shadow;
    this.trash.push(geo);
    this.scene.add(m);
    return m;
  }
  /** Something with a light of its own that no fog reaches. */
  private distant(geo: THREE.BufferGeometry, x: number, y: number, z: number) {
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    this.trash.push(mat);
    const m = this.add(geo, false, mat);
    m.position.set(x, y, z);
    m.frustumCulled = false;
    m.userData.x = x;
    this.far.push(m);
    return m;
  }

  private floor() {
    const { scene, long } = this.level;
    const L = long + 90, W = scene === "desert" || scene === "jungle" ? 70 : scene === "street" ? 13 : 12;
    let mat: THREE.MeshStandardMaterial;
    if (scene === "street") {
      const t = cobbles();
      this.trash.push(t.map, t.normal, t.rough);
      for (const q of [t.map, t.normal, t.rough]) q.repeat.set(L / 7.1, W / 7.1);
      mat = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, roughnessMap: t.rough, color: 0xd9b7a4, roughness: 0.95, envMapIntensity: 1.3 });
    } else {
      const map = floorArt(scene), each = scene === "palace" ? 6 : scene === "home" || scene === "clock" ? 4.4 : 7;
      map.repeat.set(L / each, W / each);
      this.trash.push(map);
      mat = new THREE.MeshStandardMaterial({ map, roughness: scene === "palace" ? 0.32 : scene === "roof" ? 0.55 : scene === "home" ? 0.6 : 0.95, envMapIntensity: scene === "palace" ? 1.2 : 0.9 });
    }
    if (this.air.mirror) mat.onBeforeCompile = (s) => wet(s, this.mirror);
    this.mirror.uniforms.uWet.value = scene === "roof" ? 0.62 : scene === "palace" ? 0.12 : 0.45;
    this.trash.push(mat);
    const geo = new THREE.PlaneGeometry(L, W);
    geo.rotateX(-Math.PI / 2);
    const m = this.add(geo, false, mat);
    m.receiveShadow = true;
    m.position.set(long / 2, 0, scene === "desert" || scene === "jungle" ? -W / 2 + 8 : W / 2 - 5.2);
    this.flat.push(m);
  }

  /* the room where it starts */
  private home() {
    const s = this.at(2), r = rng(8);
    const wall = 0x2f5a62;
    s.box(36, 6, 0.3, 10, 3, -3, wall, { r: 0 }).box(36, 1, 0.1, 10, 0.5, -2.82, 0x8a5a36, { r: 0 }).box(36, 0.1, 0.16, 10, 1.03, -2.8, 0xb07a48, { r: 0 }).box(36, 0.2, 0.2, 10, 5.4, -2.8, 0xeadfc8, { r: 0 });
    for (let i = 0; i < 36; i += 1) for (let k = 0; k < 4; k += 1) s.ball(0.045, -7 + i + (k % 2) * 0.5, 1.6 + k * 1, -2.84, 0x5a9a98, { seg: 5, sz: 0.3 });
    // A window on the night, with the moon in it.
    s.box(2.7, 2.3, 0.1, 8.6, 3, -2.8, 0xf4ead8, { r: 0.02 }).box(2.4, 2, 0.08, 8.6, 3, -2.76, 0x101a44, { r: 0, glow: 0.7 }).box(0.08, 2, 0.1, 8.6, 3, -2.72, 0xf4ead8, { r: 0 }).box(2.4, 0.08, 0.1, 8.6, 3, -2.72, 0xf4ead8, { r: 0 }).ball(0.3, 9.2, 3.45, -2.72, 0xfff6d8, { sz: 0.1, glow: 2, seg: 18 });
    for (let i = 0; i < 9; i += 1) s.box(0.24, 0.3 + r() * 0.6, 0.02, 7.55 + i * 0.27, 2.2 + r() * 0.15, -2.71, 0x070b22, { r: 0, glow: 0.2 }).box(0.05, 0.06, 0.02, 7.55 + i * 0.27, 2.25, -2.69, 0xffcf70, { r: 0, glow: 2 });
    for (let i = 0; i < 16; i += 1) s.ball(0.016, 7.5 + r() * 2.2, 2.9 + r() * 0.95, -2.71, 0xffffff, { glow: 2, seg: 5 });
    for (const e of [-1, 1]) s.box(0.5, 2.7, 0.14, 8.6 + e * 1.5, 2.9, -2.66, 0xb23a55, { r: 0.05 });
    // Books, and one shelf that has given up.
    s.box(2.5, 3.8, 0.5, 2.1, 1.9, -2.6, DARK, { r: 0.02 });
    for (let k = 0; k < 4; k += 1) { s.box(2.3, 0.82, 0.3, 2.1, 0.55 + k * 0.9, -2.46, 0x1c100a, { r: 0 }); let x = 1; while (x < 3.1) { const w = 0.07 + r() * 0.1, h = 0.45 + r() * 0.28; s.box(w, h, 0.3, x + w / 2, 0.15 + k * 0.9 + h / 2, -2.34, [0xc23b3b, 0x2b7a6b, 0xe0a83e, 0x3a63c9, 0xf4efe6, 0x7a5aa6][Math.floor(r() * 6)], { r: 0, rz: r() < 0.1 ? 0.2 : 0 }); x += w + 0.012; } }
    // The desk: what page 212 of 900 looks like from outside.
    const d = new Shape();
    d.box(1.1, 0.08, 1.7, 0.98, 0.98, 0, 0xb5753a).box(0.06, 0.95, 0.06, 0.52, 0.47, 0.75, DARK).box(0.06, 0.95, 0.06, 1.45, 0.47, 0.75, DARK).box(0.06, 0.95, 0.06, 0.52, 0.47, -0.75, DARK).box(0.06, 0.95, 0.06, 1.45, 0.47, -0.75, DARK);
    d.box(0.36, 0.05, 0.5, 0.7, 1.045, 0, 0xfff8e8, { r: 0.01 }).box(0.02, 0.055, 0.5, 0.7, 1.05, 0, 0x7a1626, { r: 0 });
    for (let i = 0; i < 7; i += 1) d.box(0.42, 0.09, 0.32, 1.15 + (i % 2) * 0.03, 1.07 + i * 0.09, -0.6, [0xc23b3b, 0x2b7a6b, 0xe0a83e, 0x3a63c9][i % 4], { r: 0.01, ry: (i % 3) * 0.14 });
    d.cyl(0.13, 0.15, 0.04, 1.2, 1.04, 0.62, IRON).cyl(0.02, 0.02, 0.6, 1.2, 1.32, 0.62, IRON, { rz: -0.1 }).cyl(0.08, 0.2, 0.22, 1.1, 1.66, 0.62, 0x2b7a6b, { rz: -0.5 }).ball(0.09, 1.04, 1.58, 0.62, 0xffe0a0, { glow: 4, seg: 10 });
    d.cyl(0.06, 0.05, 0.13, 0.85, 1.09, 0.5, 0xf4efe6, { seg: 12 }).box(0.8, 0.09, 0.75, 0, 0.62, 0, 0x8a4a22).box(0.09, 0.95, 0.75, -0.4, 1.1, 0, 0x8a4a22);
    for (const [x, z] of [[-0.34, 0.32], [-0.34, -0.32], [0.36, 0.32], [0.36, -0.32]]) d.box(0.07, 0.62, 0.07, x, 0.31, z, 0x5a2c14);
    this.settle(d, 5.2, 0, 1);
    // A bed nobody has slept in, a rug, a plant, and in the corner a bowl. An empty one.
    s.box(3.4, 0.5, 1.7, -2, 0.35, -1.8, DARK, { r: 0.05 }).box(3.3, 0.3, 1.65, -2, 0.7, -1.8, 0xf4efe6, { r: 0.1 }).box(2.3, 0.34, 1.7, -1.5, 0.72, -1.78, 0x3a63c9, { r: 0.12 }).box(0.6, 0.24, 1.1, -3.3, 0.95, -1.8, 0xffffff, { r: 0.1 });
    s.cyl(2.3, 2.3, 0.03, 5.8, 0.015, 0.2, 0x8a2a3f, { seg: 40, sz: 0.6 }).cyl(1.9, 1.9, 0.035, 5.8, 0.02, 0.2, 0xe0a83e, { seg: 40, sz: 0.6 }).cyl(1.7, 1.7, 0.04, 5.8, 0.025, 0.2, 0x2f3f7a, { seg: 40, sz: 0.6 });
    s.cyl(0.3, 0.22, 0.5, 11.2, 0.25, -2.1, 0xb5562f, { seg: 14 });
    for (let i = 0; i < 9; i += 1) { const a = i * 0.7; s.lock([[11.2, 0.5, -2.1], [11.2 + Math.cos(a) * 0.35, 1.1, -2.1 + Math.sin(a) * 0.25], [11.2 + Math.cos(a) * 0.7, 1.2 + (i % 3) * 0.2, -2.1 + Math.sin(a) * 0.4]], 0.06, 0x3f8a3a, { seg: 6 }); }
    s.cyl(0.24, 0.19, 0.12, 9.6, 0.06, -1.5, 0xff6fb0, { seg: 18 }).cyl(0.19, 0.17, 0.02, 9.6, 0.115, -1.5, 0x7a2f50, { seg: 18 }).box(0.24, 0.07, 0.01, 9.6, 0.06, -1.29, 0xffffff, { r: 0 });
    for (let i = 0; i < 24; i += 1) s.ball(0.045, -4 + i * 0.7, 4.6 + Math.abs(Math.sin(i * 0.75)) * 0.4, -2.7, [0xffcf70, 0xff8aa8, 0x8ad8ff][i % 3], { glow: 2.6, seg: 7 });
    // The story so far, in posters.
    s.box(1.1, 1.5, 0.04, 5.3, 3.4, -2.8, 0xffc12e, { r: 0 }).box(0.94, 1.32, 0.05, 5.3, 3.4, -2.79, 0x7a2f8a, { r: 0 }).cyl(0.3, 0.3, 0.03, 5.3, 3.55, -2.76, 0xffb52e, { rx: Math.PI / 2, glow: 0.6, seg: 20 });
    // The way out.
    s.box(1.7, 3.5, 0.12, 14.6, 1.75, -2.8, 0xf4ead8, { r: 0.02 }).box(1.4, 3.3, 0.1, 14.6, 1.67, -2.74, 0x7a3a22, { r: 0.02 }).box(1, 1.1, 0.05, 14.6, 2.4, -2.68, 0x8f4a2c, { r: 0.02 }).box(1, 1.1, 0.05, 14.6, 0.95, -2.68, 0x8f4a2c, { r: 0.02 }).ball(0.07, 15.15, 1.6, -2.62, BRASS, { glow: -0.6, seg: 10 });
    this.mess();
  }
  private dirt: THREE.Mesh | null = null;
  /** What happens when nobody agrees on whose turn it is. All of it goes at once, when somebody finally does it. */
  private mess() {
    const s = new Shape(), r = rng(77), pick = (list: number[]) => list[Math.floor(r() * list.length)];
    const plate = (x: number, y: number, z: number, tip = 0) => { s.cyl(0.24, 0.13, 0.05, x, y, z, 0xf0e8d8, { seg: 18, rz: tip }).cyl(0.14, 0.14, 0.02, x, y + 0.028, z, pick([0x9a5a1c, 0x7a2a12, 0x5a6a1e, 0xc77a22]), { seg: 12, rz: tip }); };
    // Towers of plates along the wall, and strays on the floor.
    for (const [x, z, n] of [[7.4, -1.9, 9], [8.1, -2.2, 14], [10.4, -2.1, 11], [12.5, -1.9, 7], [13, -2.3, 12]]) for (let i = 0; i < n; i += 1) plate(x + Math.sin(i * 0.7 + x) * 0.04, 0.05 + i * 0.075, z + Math.cos(i * 0.9) * 0.03, (r() - 0.5) * 0.12);
    for (const [x, z] of [[7.9, 1.1], [9.2, 1.45], [12.3, 1.2], [13.6, 1.5], [11, -1.3], [6.9, -1.2], [15.4, 1.1]]) plate(x, 0.05, z, (r() - 0.5) * 0.2);
    // Pizza, from before.
    for (const [x, z, a] of [[8.9, -1.5, 0.3], [6.2, -1.9, -0.5], [14.8, -1.6, 0.8]]) { s.box(0.8, 0.08, 0.8, x, 0.05, z, 0xb98a5a, { ry: a, r: 0.01 }).box(0.8, 0.8, 0.05, x - Math.sin(a) * 0.45, 0.42, z - Math.cos(a) * 0.45, 0xc99a68, { ry: a, rx: -0.25, r: 0.01 }).cyl(0.32, 0.32, 0.02, x, 0.1, z, 0xe0a83e, { seg: 18 }); for (let i = 0; i < 5; i += 1) s.cyl(0.05, 0.05, 0.02, x + Math.cos(i * 1.3) * 0.18, 0.115, z + Math.sin(i * 1.3) * 0.18, 0xb3301a, { seg: 8 }); }
    // Laundry. It is hard to say whose.
    for (const [x, z, c] of [[9.8, -1.7, 0x3a63c9], [10.1, -1.5, 0xc23b3b], [7, 1.5, 0x1f5a4c], [13.9, -1.4, 0xe0a83e], [14.2, -1.6, 0x7a5aa6], [10.4, 1.5, 0xf4efe6]]) s.ball(0.34, x, 0.09, z, c, { sy: 0.32, sz: 0.8 }).ball(0.22, x + 0.26, 0.08, z + 0.12, c, { sy: 0.36 }).cap(0.08, 0.3, x - 0.25, 0.08, z + 0.15, c, { rz: Math.PI / 2, ry: r() * 3 });
    // Cans, cups, bags, and what he does when he cannot find a cigarette.
    for (let i = 0; i < 16; i += 1) { const front = i % 2 === 0, x = 6.6 + r() * 9, z = front ? 1 + r() * 0.8 : -1.2 - r() * 0.9; if (r() < 0.6) s.cyl(0.06, 0.06, 0.2, x, 0.06, z, pick([0xe0281a, 0x2b7a6b, 0xd8dce4, 0x3a63c9]), { rz: Math.PI / 2, ry: r() * 3, seg: 10, glow: -0.4 }); else s.ball(0.09, x, 0.07, z, 0xf4efe6, { seg: 6 }); }
    for (const [x, z] of [[11.6, -2.2], [6.4, -2.2]]) s.ball(0.42, x, 0.36, z, 0x1c1c22, { sy: 0.95, glow: -0.3 }).cap(0.07, 0.16, x, 0.8, z, 0x1c1c22, { rz: 0.3 });
    // Spills, and flies' favourite corner.
    for (const [x, z, c] of [[8.4, 0.9, 0x6a4020], [12.8, 0.7, 0x5a6a1e], [10.9, 1.3, 0x7a2a12]]) s.ball(0.4, x, 0.012, z, c, { sy: 0.02, sz: 0.6 }).ball(0.2, x + 0.4, 0.012, z + 0.1, c, { sy: 0.03 });
    this.dirt = this.add(s.done(), true);
  }

  /** Shapes laid out ahead of somebody sitting at x, turned the way they are turned. */
  private settle(s: Shape, x: number, z: number, face: number) {
    const m = this.add(s.done(), true);
    m.position.set(x, 0, z);
    m.rotation.y = face === 1 ? -0.42 : Math.PI + 0.42;
    return m;
  }

  /** A desk, a chair worth more than the desk, and a great deal of light. */
  private studio(x: number) {
    const s = new Shape(), P = 0x8a3dff, C = 0x2de2e6;
    s.box(0.95, 0.07, 1.9, 1, 0.98, 0, 0x17171c).box(0.97, 0.03, 1.92, 1, 0.93, 0, P, { r: 0, glow: 2 });
    for (const z of [-0.85, 0.85]) s.box(0.7, 0.95, 0.07, 1, 0.47, z, 0x22222c);
    s.box(0.07, 0.72, 1.15, 1.3, 1.52, -0.1, 0x101014, { r: 0.03 }).box(0.03, 0.6, 1.02, 1.255, 1.52, -0.1, 0x7fd8ff, { r: 0, glow: 1.5 }).box(0.02, 0.36, 0.05, 1.345, 1.52, -0.1, C, { r: 0, glow: 2.4 }).cyl(0.03, 0.03, 0.25, 1.32, 1.1, -0.1, 0x22222c).cyl(0.15, 0.17, 0.03, 1.3, 1.03, -0.1, 0x22222c);
    s.box(0.2, 0.035, 0.6, 0.68, 1.03, -0.05, 0x22222c, { r: 0.01 }).box(0.17, 0.02, 0.56, 0.68, 1.05, -0.05, P, { r: 0, glow: 1.4 }).cap(0.035, 0.05, 0.68, 1.04, 0.42, C, { rz: Math.PI / 2, glow: 1.2 });
    // The chair.
    s.box(0.72, 0.13, 0.68, 0, 0.6, 0, 0x17171c, { r: 0.05 }).box(0.15, 1.25, 0.66, -0.4, 1.2, 0, 0x17171c, { r: 0.06, rz: 0.08 }).box(0.16, 0.9, 0.12, -0.38, 1.2, 0.2, 0xe23b5b, { r: 0.03, rz: 0.08 }).box(0.16, 0.9, 0.12, -0.38, 1.2, -0.2, 0xe23b5b, { r: 0.03, rz: 0.08 }).cyl(0.05, 0.05, 0.45, 0, 0.35, 0, IRON, { glow: -0.7 });
    for (let i = 0; i < 5; i += 1) { const a = (i / 5) * Math.PI * 2; s.box(0.4, 0.05, 0.07, Math.cos(a) * 0.2, 0.1, Math.sin(a) * 0.2, IRON, { ry: -a, r: 0.01 }).ball(0.05, Math.cos(a) * 0.38, 0.05, Math.sin(a) * 0.38, 0x101014, { seg: 7 }); }
    // The machine, the light, and lunch.
    s.box(0.5, 0.62, 0.28, 1.05, 0.34, -0.55, 0x101014, { r: 0.03 }).box(0.02, 0.5, 0.2, 0.79, 0.34, -0.55, P, { r: 0, glow: 1.6 }).ring(0.27, 0.028, 1.4, 2.25, 0.75, 0xffffff, { ry: Math.PI / 2, glow: 2.6, seg: 28 }).cyl(0.02, 0.02, 2.1, 1.45, 1, 0.8, IRON).box(0.24, 0.05, 0.24, 1, 1.04, 0.78, 0xe0a83e, { r: 0.01 });
    this.settle(s, x, -1.75, -1);
    const g = new THREE.PlaneGeometry(3.4, 2.4);
    const mat = new THREE.MeshBasicMaterial({ color: 0x5a3dff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false });
    this.trash.push(g, mat);
    this.screen = mat;
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, 1.3, -2.6);
    this.scene.add(m);
    this.flat.push(m);
  }

  private street() {
    const { long } = this.level, r = rng(3);
    const houses = Array.from({ length: 6 }, (_, i) => houseShape(i + 1));
    // These windows are a good deal closer than the ones you run past.
    houses.forEach((h) => { this.trash.push(h); const g = h.getAttribute("glow"), c = h.getAttribute("color"); for (let i = 0; i < g.count; i += 1) if (g.getX(i) > 0) { g.setX(i, g.getX(i) * 0.3); c.setXYZ(i, c.getX(i) * 0.62, c.getY(i) * 0.4, c.getZ(i) * 0.3); } });
    for (let i = -2, x = -HOUSE; x < long + 24; i += 1, x += HOUSE) {
      // Now and then a gap with the sea in it.
      if (i % 5 === 3) { this.at(x).box(HOUSE, 1.1, 0.4, x, 0.55, -3.2, 0x8a6f62, { r: 0.04 }).box(HOUSE, 0.14, 0.56, x, 1.15, -3.2, 0xd8c0a0, { r: 0.04 }); this.tree(this.at(x), x + 2, -4.6, r); continue; }
      const m = new THREE.Mesh(houses[(i + 20) % 6], this.paint);
      m.castShadow = m.receiveShadow = true;
      m.position.set(x, 0, -2.75);
      this.scene.add(m);
    }
    this.distant(skylineShape(), 40, -8, -235);
    const g = [0, 1, 2].map((i) => garlandShape(i));
    g.forEach((q) => this.trash.push(q));
    for (let x = 3, i = 0; x < long + 12; x += 9.2, i += 1) { const m = new THREE.Mesh(g[i % 3], this.paint); m.position.set(x, -0.1, -1.5); this.scene.add(m); }
    for (let x = -10; x < long + 14; x += 1) {
      const s = this.at(x, false);
      s.box(0.98, 0.16, 0.36, x, 0.05, -2.45, x % 2 ? 0xc9b8a8 : 0xb8a698, { r: 0 });
      for (const z of [1.5, 2.6]) s.box(1, 0.02, 0.09, x, 0.012, z, 0x8a8a94, { r: 0, glow: -0.9 });
    }
    for (let x = 6; x < long + 10; x += 11.5) {
      const s = this.at(x);
      s.cyl(0.06, 0.1, 4.2, x, 2.1, -2.2, 0x1c2a33, { glow: -0.3 }).box(0.9, 0.06, 0.06, x + 0.4, 4.1, -2.2, 0x1c2a33).ball(0.22, x + 0.8, 3.85, -2.2, 0xffcf85, { glow: 2.6, seg: 12 }).cyl(0.05, 0.2, 0.14, x + 0.8, 4.1, -2.2, 0x1c2a33);
      const t = x + 4.5;
      s.cyl(0.42, 0.42, 0.05, t, 0.74, -1.9, 0xb3713a, { seg: 20 }).cyl(0.04, 0.05, 0.72, t, 0.36, -1.9, 0x2a2230).cyl(0.05, 0.035, 0.11, t + 0.1, 0.82, -1.9, 0xb3401a, { glow: 0.4, seg: 10 }).box(0.36, 0.05, 0.36, t + 0.75, 0.45, -1.9, 0xc23b3b).cyl(0.03, 0.03, 0.44, t + 0.75, 0.22, -1.9, 0x5a2c14);
    }
  }
  private tree(s: Shape, x: number, z: number, r: () => number) {
    s.cyl(0.16, 0.26, 3, x, 1.5, z, 0x5a3a24, { seg: 9 });
    for (let i = 0; i < 9; i += 1) s.ball(0.8 + r() * 0.5, x + (r() - 0.5) * 2.2, 3.4 + r() * 1.5, z + (r() - 0.5) * 1.4, [0x4a8a3a, 0x3a7a34, 0x6aa044][i % 3], { seg: 8, sy: 0.8 });
  }

  private jungle() {
    const { long } = this.level, r = rng(21);
    const trunk = (x: number, z: number, R: number, H: number, c: number) => {
      const s = this.at(x, false), t = (r() - 0.5) * 0.12;
      s.cyl(R * 0.62, R, H, x, H / 2, z, c, { seg: 10, rz: t });
      for (let k = 0; k < 5; k += 1) { const a = k * 1.26 + r(); s.lock([[x + Math.cos(a) * R * 0.5, 1.5, z + Math.sin(a) * R * 0.5], [x + Math.cos(a) * R * 1.2, 0.5, z + Math.sin(a) * R * 1.2], [x + Math.cos(a) * R * 2.5, -0.1, z + Math.sin(a) * R * 2.2]], R * 0.34, c, { seg: 7 }); }
      s.ball(R * 0.7, x + R * 0.5, 0.7 + r() * 2, z + R * 0.7, 0x5c8a2e, { sy: 1.5, sz: 0.4, seg: 7 });
    };
    for (let x = -8; x < long + 14; x += 4.4) {
      trunk(x + r() * 2, -3.8 - r() * 2.4, 0.5 + r() * 0.4, 15, [0x4a3826, 0x3c2e20, 0x54402c][Math.floor(r() * 3)]);
      trunk(x + r() * 4, -9 - r() * 5, 0.5 + r() * 0.5, 18, 0x35443a);
      const s = this.at(x, false);
      for (let k = 0; k < 6; k += 1) s.ball(1.5 + r() * 1.6, x + r() * 5, 8.4 + r() * 3, -3 - r() * 4, [0x2f6a2a, 0x24561f, 0x3f8030][k % 3], { sy: 0.55, seg: 8 });
      for (let k = 0; k < 3; k += 1) { const vx = x + r() * 4.4, h = 3 + r() * 3; s.lock([[vx, 9, -2.8], [vx + 0.3, 9 - h * 0.5, -2.6], [vx - 0.1, 9 - h, -2.7]], 0.045, 0x3f6a2a, { seg: 8 }); for (let q = 0; q < 6; q += 1) s.ball(0.13, vx + (r() - 0.5) * 0.4, 9 - h * (0.2 + q * 0.15), -2.6, 0x5a9a34, { sz: 0.3, seg: 5 }); }
    }
    for (let x = -8; x < long + 14; x += 1.25) {
      const s = this.at(x, false), z = -2.2 - r() * 1.6, h = 0.5 + r() * 0.6, c = [0x4a8a2e, 0x35702a, 0x6aa53a][Math.floor(r() * 3)];
      for (let k = 0; k < 7; k += 1) { const a = k * 0.9 + r(); s.lock([[x, 0, z], [x + Math.cos(a) * h * 0.5, h, z + Math.sin(a) * h * 0.4], [x + Math.cos(a) * h * 1.2, h * 0.7, z + Math.sin(a) * h]], 0.07, c, { seg: 5 }); }
      if (r() < 0.3) { const m = r() < 0.5 ? 0x5affd8 : 0xff9a5a, y = 0.18 + r() * 0.2; s.cyl(0.03, 0.045, y, x + 0.5, y / 2, z + 0.7, 0xf4ead8, { seg: 7 }).ball(0.13, x + 0.5, y, z + 0.7, m, { sy: 0.55, glow: 1.5, seg: 9 }); }
      if (r() < 0.4) s.ball(0.3 + r() * 0.4, x, 0.02, z + 0.6, 0x5a6a48, { sy: 0.6, seg: 7 });
      if (r() < 0.35) { const fz = 2.6 + r() * 1.4; for (let k = 0; k < 6; k += 1) { const a = k * 1.05; s.lock([[x, 0, fz], [x + Math.cos(a) * 0.25, 0.3, fz + Math.sin(a) * 0.2], [x + Math.cos(a) * 0.55, 0.16, fz + Math.sin(a) * 0.4]], 0.045, c, { seg: 5 }); } }
    }
    this.mote(70, new Shape().ball(0.03, 0, 0, 0, 0xd8ff7a, { glow: 4, seg: 5 }));
  }

  private gear(R: number, t = 0.3, c = BRASS) {
    const s = new Shape(false), n = Math.round(R * 9), H = Math.PI / 2;
    s.ring(R * 0.82, R * 0.1, 0, 0, 0, c, { seg: 40, sz: (t / R) * 4, glow: -0.65 }).cyl(R * 0.22, R * 0.22, t * 1.3, 0, 0, 0, c, { rx: H, seg: 18, glow: -0.65 }).cyl(R * 0.09, R * 0.09, t * 1.7, 0, 0, 0, 0x34363f, { rx: H, glow: -0.7 });
    for (let i = 0; i < n; i += 1) { const a = (i / n) * Math.PI * 2; s.box(R * 0.13, R * 0.13, t, Math.cos(a) * R * 0.96, Math.sin(a) * R * 0.96, 0, c, { rz: a, r: 0, glow: -0.65 }); }
    for (let i = 0; i < 3; i += 1) s.box(R * 1.6, R * 0.11, t * 0.6, 0, 0, 0, c, { rz: (i * Math.PI) / 3, r: 0, glow: -0.6 });
    return s.done();
  }
  private clock() {
    const { long } = this.level, r = rng(12);
    for (let x = -10; x < long + 14; x += 2) {
      const s = this.at(x, false);
      for (let k = 0; k < 7; k += 1) s.box(1.96, 1.36, 0.3, x + (k % 2), 0.7 + k * 1.4, -4.9, [0x3a4446, 0x333c40, 0x424a48][Math.floor(r() * 3)], { r: 0 });
      if (Math.round(x) % 8 === 0) s.box(0.55, 10, 0.55, x, 5, -4.4, 0x4a2f1e, { r: 0 }).box(0.7, 0.3, 0.7, x, 0.15, -4.4, 0x34363f, { r: 0, glow: -0.6 }).box(3.4, 0.35, 0.35, x + 1.1, 8, -4.3, 0x4a2f1e, { rz: 0.7, r: 0 }).box(3.4, 0.35, 0.35, x - 1.1, 8, -4.3, 0x4a2f1e, { rz: -0.7, r: 0 });
      s.box(2, 0.5, 0.6, x, 9.2, -4.2, 0x4a2f1e, { r: 0 }).cyl(0.09, 0.09, 2, x, 0.9, -4.55, 0xb5702e, { rz: Math.PI / 2, glow: -0.7 }).cyl(0.06, 0.06, 2, x, 1.2, -4.55, 0x8a8c94, { rz: Math.PI / 2, glow: -0.7 }).box(2, 0.1, 0.12, x, 0.05, 2.9, BRASS, { r: 0, glow: -0.6 });
      if (Math.round(x) % 12 === 4) s.box(0.25, 0.5, 0.25, x, 3.1, -4.5, 0xffb850, { glow: 2.4, r: 0.02 }).box(0.32, 0.06, 0.32, x, 3.38, -4.5, IRON).box(0.32, 0.06, 0.32, x, 2.82, -4.5, IRON);
    }
    // Faces: this is the back of them, with the day coming through.
    const face = (x: number, y: number, R: number) => {
      const s = this.at(x, false);
      s.cyl(R, R, 0.1, x, y, -4.62, 0xffdf9a, { rx: Math.PI / 2, seg: 48, glow: 0.55 }).ring(R, 0.16, x, y, -4.5, 0x5a3a1e, { seg: 48 }).ring(R * 0.66, 0.04, x, y, -4.52, 0x7a4a1e, { seg: 40 });
      for (let i = 0; i < 12; i += 1) { const a = (i / 12) * Math.PI * 2; s.box(i % 3 ? 0.1 : 0.2, R * 0.2, 0.06, x + Math.sin(a) * R * 0.83, y + Math.cos(a) * R * 0.83, -4.52, 0x3a2412, { rz: -a, r: 0 }); }
      [[R * 0.78, 0.13, -0.5], [R * 0.5, 0.2, -0.045]].forEach(([l, w, v], i) => { const m = this.add(new Shape(false).box(w, l, 0.06, 0, l * 0.42, 0, 0x24160c, { r: 0 }).cyl(w, w, 0.1, 0, 0, 0, 0x24160c, { rx: Math.PI / 2 }).done()); m.position.set(x, y, -4.42 + i * 0.05); m.rotation.z = i * 2.4; this.turning.push({ m, v }); });
    };
    for (let x = 18.5; x < long + 6; x += 40) face(x, 5.2, 3.3);
    const small = this.gear(0.9), mid = this.gear(1.6), big = this.gear(2.6, 0.4, 0xb5702e);
    this.trash.push(small, mid, big);
    for (let x = -4; x < long + 10; x += 13) {
      const put = (g: THREE.BufferGeometry, dx: number, y: number, z: number, v: number) => { const m = new THREE.Mesh(g, this.paint); m.position.set(x + dx, y, z); m.castShadow = true; this.scene.add(m); this.turning.push({ m, v }); };
      put(big, 0, 3 + r() * 3, -4.1, 0.25); put(mid, 3.9, 4.4, -4, -0.41); put(small, 6, 2.6, -3.9, 0.7); put(small, -3.2, 6.6, -3.8, -0.7);
    }
    this.mote(50, new Shape().ball(0.018, 0, 0, 0, 0xffd890, { glow: 1.6, seg: 5 }));
  }
  /** Pendulums: a rod, a blade of brass, and an appointment. */
  private hang() {
    for (const q of this.level.swings ?? []) {
      const s = new Shape();
      s.cyl(0.04, 0.05, q.long, 0, -q.long / 2, 0, 0x8a8c94, { glow: -0.8 }).cyl(0.62, 0.62, 0.12, 0, -q.long, 0, BRASS, { rx: Math.PI / 2, seg: 30, glow: -0.8 }).cyl(0.44, 0.44, 0.16, 0, -q.long, 0, 0xb5702e, { rx: Math.PI / 2, seg: 26, glow: -0.7 }).ring(0.64, 0.035, 0, -q.long, 0, 0xff4a2a, { seg: 30, glow: 1.6 });
      const m = this.add(s.done(), true);
      m.position.set(q.x, q.long + 1.1, 0);
      m.frustumCulled = false;
      this.swings.push(m);
    }
  }

  private desert() {
    const { long } = this.level, r = rng(31);
    for (let x = -30; x < long + 40; x += 9) {
      const s = this.at(x, false);
      s.ball(9 + r() * 7, x + r() * 6, -1.6, -20 - r() * 14, 0xe0b878, { sy: 0.26 + r() * 0.16, seg: 18 }).ball(7 + r() * 4, x + r() * 6, -1, -11 - r() * 3, 0xd8ac6a, { sy: 0.2, seg: 16 });
      s.box(10 + r() * 9, 9 + r() * 11, 6, x * 1.2, 4, -62 - r() * 18, [0xc98a5a, 0xb87a50, 0xd49a68][Math.floor(r() * 3)], { r: 0 });
      if (r() < 0.55) this.palm(s, x + r() * 5, -4.5 - r() * 2.5, r);
      if (r() < 0.5) s.ball(0.5 + r() * 0.5, x + r() * 8, 0.05, -3 - r(), 0xa87a50, { sy: 0.7, seg: 7 });
    }
    for (let x = -8; x < long + 14; x += 3) {
      const s = this.at(x, false);
      s.box(0.12, 1.5, 0.12, x, 0.75, -3.1, 0x6a4c2a, { r: 0, rz: (r() - 0.5) * 0.12 });
      for (const y of [0.6, 1.2]) s.ring(0.19, 0.014, x + 1.5, y, -3.1, 0x6a6c74, { ry: Math.PI / 2, glow: -0.6, seg: 10 }).box(3, 0.02, 0.02, x + 1.5, y, -3.1, 0x6a6c74, { r: 0, glow: -0.6 });
      for (let k = 0; k < 6; k += 1) s.ring(0.16, 0.012, x + k * 0.5, 1.42, -3.1, 0x7a7c84, { ry: 0.9, glow: -0.6, seg: 9 });
    }
    // The camp.
    for (let x = 12; x < long; x += 19) {
      const s = this.at(x);
      s.add(new THREE.CylinderGeometry(2, 2, 4.4, 3), x, 0.95, -6.2, 0x6a7a44, { rz: Math.PI / 2, ry: 0, rx: Math.PI / 6 * 0 }).box(0.9, 1.5, 0.1, x + 0.2, 0.75, -4.6, 0x3a4424, { r: 0 });
      s.cyl(0.05, 0.06, 5, x + 4.4, 2.5, -4, 0x9a9c94).box(1.5, 0.9, 0.03, x + 5.2, 4.5, -4, 0xffffff, { r: 0 }).box(1.5, 0.3, 0.035, x + 5.2, 4.8, -4, 0xff8a3d, { r: 0 }).box(1.5, 0.3, 0.035, x + 5.2, 4.2, -4, 0x5a2f8a, { r: 0 });
      for (let k = 0; k < 3; k += 1) s.cyl(0.32, 0.32, 0.92, x - 4 + k * 0.7, 0.46, -2.6 - (k % 2) * 0.4, [0xc23b3b, 0x4a5a2a, 0x4a5a2a][k], { seg: 16 }).ring(0.325, 0.02, x - 4 + k * 0.7, 0.62, -2.6 - (k % 2) * 0.4, 0x2a2c26, { rx: Math.PI / 2 });
    }
  }
  private palm(s: Shape, x: number, z: number, r: () => number) {
    const h = 4 + r() * 2, t = (r() - 0.5) * 1.6;
    s.lock([[x, 0, z], [x + t * 0.3, h * 0.5, z], [x + t, h, z]], 0.24, 0x8a6238, { seg: 10 });
    for (let k = 0; k < 9; k += 1) { const a = k * 0.7; s.lock([[x + t, h, z], [x + t + Math.cos(a) * 0.9, h + 0.5, z + Math.sin(a) * 0.9], [x + t + Math.cos(a) * 2.1, h - 0.5, z + Math.sin(a) * 2]], 0.13, k % 2 ? 0x4f8a34 : 0x3f7a2c, { seg: 8 }); }
  }

  private roof() {
    const { long } = this.level, r = rng(44);
    for (let x = -12; x < long + 16; x += 4) {
      const s = this.at(x, false);
      s.box(4, 0.95, 0.4, x, 0.47, -3.1, 0x6a6e88, { r: 0 }).box(4, 0.12, 0.56, x, 1, -3.1, 0x8a8eaa, { r: 0 });
      if (r() < 0.4) s.cyl(0.03, 0.04, 3.4, x, 2.4, -3, IRON).box(1.1, 0.03, 0.03, x, 3.7, -3, IRON, { r: 0 }).box(0.8, 0.03, 0.03, x, 3.3, -3, IRON, { r: 0 }).ball(0.07, x, 4.1, -3, 0xff2a3a, { glow: 4, seg: 7 });
      if (r() < 0.5) s.cyl(0.13, 0.13, 3.6, x + 1, 0.2, -2.5, 0x7a4a3a, { rz: Math.PI / 2, seg: 9 });
    }
    // The rest of the city, still awake.
    for (const [z, lo, hi, gap, dim] of [[-12, 4, 14, 7, 0x24264a], [-26, 12, 30, 9, 0x1c1e40], [-52, 26, 60, 13, 0x151738]] as const) for (let x = -50; x < long + 60; x += gap) {
      const h = lo + r() * (hi - lo), w = gap * (0.66 + r() * 0.3), s = this.at(x, false), y0 = -14;
      s.box(w, h - y0, w * 0.8, x, (h + y0) / 2, z, dim, { r: 0 });
      const cols = Math.max(2, Math.floor(w / 1.3)), c = [0xffcf70, 0xffe8b0, 0x8ad8ff, 0xff9ac8][Math.floor(r() * 4)];
      for (let i = 0; i < cols; i += 1) for (let y = -3; y < h - 1; y += 1.9) if (r() < 0.42) s.add(new THREE.PlaneGeometry(0.62, 0.95), x - w / 2 + (i + 0.5) * (w / cols), y, z + w * 0.4 + 0.03, r() < 0.8 ? c : 0xffffff, { glow: 0.9 + r() });
      if (r() < 0.35) s.box(w * 0.7, 1.2, 0.2, x, h + 0.9, z + w * 0.3, [0xff3d9a, 0x2de2e6, 0xffc12e, 0x7aff6a][Math.floor(r() * 4)], { r: 0, glow: 2.2 });
    }
    // What the city is selling tonight.
    [["BİRYANİ 24/7", "#ffb52e", 14, 5.9], ["AŞK", "#ff3d9a", 30, 6], ["爱", "#ff4a4a", 44, 6], ["KEDİ MAMASI", "#2de2e6", 66, 6]].forEach(([text, col, x, y]) => {
      const c = document.createElement("canvas");
      c.width = 512; c.height = 128;
      const g = c.getContext("2d")!;
      g.font = "900 82px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.shadowColor = String(col); g.shadowBlur = 26; g.strokeStyle = String(col); g.lineWidth = 7; g.strokeText(String(text), 256, 66, 480); g.fillStyle = "#fff"; g.shadowBlur = 8; g.fillText(String(text), 256, 66, 480);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(1.7, 1.7, 1.7) });
      const geo = new THREE.PlaneGeometry(6, 1.5);
      this.trash.push(t, mat);
      this.add(geo, false, mat).position.set(Number(x), Number(y), -5.4);
      this.at(Number(x), false).box(6.3, 1.7, 0.2, Number(x), Number(y), -5.6, 0x0c0a18, { r: 0 }).box(0.14, 6, 0.14, Number(x) - 2, Number(y) - 3.6, -5.7, IRON, { r: 0 }).box(0.14, 6, 0.14, Number(x) + 2, Number(y) - 3.6, -5.7, IRON, { r: 0 });
    });
    this.mote(420, new Shape(false).box(0.007, 0.55, 0.007, 0, 0, 0, 0xaac0ff, { r: 0, glow: 0.35 }));
  }

  private palace() {
    const { long } = this.level, r = rng(66);
    const H = 5.4;
    for (let x = -12.5; x < long + 18; x += 5) {
      const s = this.at(x);
      s.cyl(0.3, 0.35, H, x, H / 2, -3.7, 0xfbeadf, { seg: 18 }).cyl(0.52, 0.34, 0.36, x, H + 0.1, -3.7, BRASS, { seg: 16, glow: -0.6 }).cyl(0.46, 0.52, 0.24, x, 0.12, -3.7, 0xe0bfb4, { seg: 16 }).box(1, 0.2, 1, x, H + 0.36, -3.7, 0xfff4ea, { r: 0.03 });
      for (let i = 0; i < 11; i += 1) { const a = ((i + 0.5) / 11) * Math.PI; s.box(0.62, 0.42, 0.7, x + 2.5 + Math.cos(a) * 2.2, H + 0.5 + Math.sin(a) * 1.7, -3.7, i % 2 ? 0xd98a86 : 0xfff0e4, { rz: a - Math.PI / 2, r: 0.03 }); }
      s.box(5, 0.9, 0.9, x + 2.5, H + 2.75, -3.7, 0xfbeadf, { r: 0.03 }).box(5, 0.14, 1.06, x + 2.5, H + 3.2, -3.7, BRASS, { r: 0, glow: -0.6 });
      s.cyl(0.012, 0.012, 1.4, x + 2.5, H + 1.4, -3.5, BRASS).ball(0.24, x + 2.5, H + 0.6, -3.5, 0xffcf80, { glow: 2, seg: 12 }).ring(0.25, 0.02, x + 2.5, H + 0.6, -3.5, BRASS, { glow: -0.7 });
      if (Math.round((x + 12.5) / 5) % 2 === 0) s.box(1, 3, 0.05, x, 3.4, -3.3, [0xb23a6a, 0x3a5ab8][Math.round((x + 12.5) / 10) % 2], { r: 0.01 }).box(1.02, 0.12, 0.06, x, 1.95, -3.3, BRASS, { r: 0, glow: -0.5 }).cyl(0.26, 0.26, 0.02, x, 3.6, -3.26, BRASS, { rx: Math.PI / 2, glow: -0.4, seg: 20 });
      s.box(5, 0.7, 0.2, x + 2.5, 0.35, -4.1, 0xf6dfd4, { r: 0.02 });
      for (let k = 0; k < 7; k += 1) s.cyl(0.06, 0.09, 0.6, x + 0.6 + k * 0.62, 0.5, -3.9, 0xfff4ea, { seg: 8 });
    }
    const c = new Shape(false);
    for (let i = 0; i < 150; i += 1) c.ball(5 + r() * 9, -90 + r() * 280, -9 - r() * 6, -26 - r() * 70, [0xffe0d0, 0xffc8c0, 0xf8b0b8][i % 3], { sy: 0.45, seg: 10, glow: 0.12 });
    const dome = (x: number, z: number, k: number) => {
      c.box(14 * k, 16 * k, 10 * k, x, 0, z, 0xe8b0a8, { r: 0 }).ball(7 * k, x, 9 * k, z, 0xf4c890, { sy: 0.95, seg: 22 }).cyl(0.05, 0.4 * k, 3 * k, x, 17 * k, z, 0xffd070, { glow: 1 });
      for (const d of [-10, 10]) c.cyl(0.8 * k, 1.1 * k, 26 * k, x + d * k, 6 * k, z + 2, 0xf0c0b0, { seg: 10 }).cyl(0, 1.1 * k, 5 * k, x + d * k, 21.5 * k, z + 2, 0xc08890, { seg: 10 }).cyl(1.4 * k, 1.1 * k, 0.8 * k, x + d * k, 14 * k, z + 2, 0xffe0b0, { seg: 10 });
    };
    dome(18, -48, 0.9); dome(62, -60, 1.3); dome(108, -46, 0.8);
    this.add(c.done()).frustumCulled = false;
    // Where she has been all along: cushions, tea, and nobody tied to anything.
    const s = this.at(80);
    s.cyl(4.4, 4.5, 0.06, 80, 0.03, -0.2, 0x9a2f52, { seg: 48, sz: 0.52 }).cyl(4, 4, 0.065, 80, 0.035, -0.2, BRASS, { seg: 48, sz: 0.52 }).cyl(3.8, 3.8, 0.07, 80, 0.04, -0.2, 0x6a2450, { seg: 48, sz: 0.52 });
    const d = new Shape();
    d.box(0.95, 0.42, 1.7, 0.2, 0.3, 0, 0xfff0e4, { r: 0.05 }).box(0.9, 0.2, 1.64, 0.22, 0.56, 0, 0xd85a86, { r: 0.09 }).box(0.26, 1.1, 1.7, -0.3, 0.95, 0, 0xd85a86, { r: 0.12 }).cap(0.14, 0.4, 0.05, 0.8, 0.68, BRASS, { rz: Math.PI / 2 }).box(0.2, 0.5, 0.5, -0.1, 0.95, -0.52, 0x3a5ab8, { r: 0.09, rz: 0.2 });
    this.settle(d, 80, 0, -1);
    s.cyl(0.5, 0.5, 0.05, 80.4, 0.55, -1.5, 0xb3713a, { seg: 24 }).cyl(0.06, 0.2, 0.52, 80.4, 0.27, -1.5, DARK).cyl(0.17, 0.13, 0.24, 80.4, 0.7, -1.5, BRASS, { glow: -0.7, seg: 14 }).cyl(0.05, 0.035, 0.11, 80.7, 0.63, -1.4, 0xb3401a, { glow: 0.5, seg: 10 });
    // Exhibit A.
    s.cyl(0.24, 0.19, 0.12, 82.9, 0.12, 0.35, 0xff6fb0, { seg: 18 }).cyl(0.19, 0.17, 0.02, 82.9, 0.175, 0.35, 0x7a2f50, { seg: 18 }).box(0.24, 0.07, 0.01, 82.9, 0.12, 0.57, 0xffffff, { r: 0 });
    this.mote(60, new Shape(false).ball(0.05, 0, 0, 0, 0xffa0c0, { sy: 0.25, seg: 5, glow: 0.4 }));
  }

  private mote(n: number, s: Shape) {
    const g = s.done(), r = rng(n);
    this.trash.push(g);
    this.motes = new Pool(g, this.paint, n, this.scene);
    this.flat.push(this.motes.mesh);
    for (let i = 0; i < n; i += 1) this.moteAt.push({ x: r() * 22 - 11, y: r() * 9, z: -5 + r() * 8, v: 0.5 + r(), s: 0.7 + r() * 0.7 });
  }

  /** `x` is where the camera is looking. */
  tick(time: number, dt: number, x: number, g: Story, quality: number) {
    this.uniforms.time.value = time;
    for (const t of this.turning) t.m.rotation.z += t.v * dt;
    (this.level.swings ?? []).forEach((q, i) => { const [bx, by] = g.blade(q); this.swings[i].rotation.z = Math.atan2(bx - q.x, q.long + 1.1 - by); });
    for (const m of this.far) m.position.x = m.userData.x + x * 0.8;
    if (this.screen) this.screen.opacity = g.live ? 0.03 : 0.1 + Math.sin(time * 9) * 0.02 + Math.sin(time * 23) * 0.015;
    if (this.dirt) this.dirt.visible = !g.tidy;
    const id = this.level.scene, p = this.motes;
    this.struck = false;
    if (id === "roof") {
      this.nextBolt -= dt;
      if (this.nextBolt < 0) { this.nextBolt = 7 + Math.random() * 9; this.bolt = 1; this.struck = true; }
      this.bolt = Math.max(0, this.bolt - dt * 2.4);
      this.uniforms.bolt.value = this.bolt * (0.5 + 0.5 * Math.sin(time * 50));
    }
    if (!p) return;
    p.begin();
    const wrap = (v: number, w: number) => ((v % w) + w) % w;
    const many = id === "roof" && quality === 0 ? 0.5 : 1;
    this.moteAt.forEach((m, i) => {
      if (i > this.moteAt.length * many) return;
      const mx = x - 11 + wrap(m.x + 11 - x + (id === "palace" ? time * m.v * 0.6 : Math.sin(time * m.v * 0.4 + i) * 0.8), 22);
      if (id === "roof") p.put(mx, wrap(m.y - time * (15 + m.v * 5), 9), m.z, m.s, 0, 0, 0.05);
      else if (id === "palace") p.put(mx, wrap(m.y - time * m.v * 0.5, 8), m.z, m.s, time * m.v, time * 0.7 + i, time * m.v * 0.6);
      else p.put(mx, 0.3 + wrap(m.y + time * m.v * 0.1, 6), m.z, m.s * (0.5 + 0.5 * Math.sin(time * m.v * 2.4 + i * 1.7)) + 0.01);
    });
    p.end();
  }
  glow() { return this.white.setScalar(1 + this.bolt); }
}
