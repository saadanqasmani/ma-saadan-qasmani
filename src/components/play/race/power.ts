import * as THREE from "three";

/**
 * How much a device is asked to draw. Everybody starts at what their graphics
 * chip should manage. If that is too much, the extras go first (shade, fog,
 * shadows) and sharpness last, and it comes back once there is room for it.
 */
export type Power = 0 | 1 | 2;
/** `most`: as many pixels as are ever drawn, however big the screen. The first is only for a browser that draws without a graphics chip: on anything else, faces would turn to squares. */
const STEPS: { quality: Power; ratio: number; most: number }[] = [
  { quality: 0, ratio: 0.6, most: 0.5e6 },
  { quality: 0, ratio: 1.6, most: 1.4e6 },
  { quality: 0, ratio: 2, most: 1.7e6 },
  { quality: 0, ratio: 2.3, most: 2.2e6 },
  { quality: 1, ratio: 2.5, most: 2.2e6 },
  { quality: 2, ratio: 2.5, most: 5e6 },
];
/** From here down there is nothing left to give up but sharpness. */
const PLAIN = 3;
/** Smoothing inside the graphics chip costs four times the memory, so only the strongest get it. Phones have been known to drop the picture over it. */
export const SAMPLES: Record<Power, number> = { 0: 0, 1: 0, 2: 4 };

const KEY = "play:power-5";
const FELL = "play:power-fell";
const SOON = "play:power-reload";
const FORGET = 3 * 24 * 3600 * 1000;

let chip = "";
let guess = -1;
/** What this device should manage, going by the name of its graphics chip. */
function likely(): number {
  if (guess >= 0) return guess;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    if (gl && info) chip = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)).slice(0, 80);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { /* a browser that keeps it to itself */ }
  const strong = /nvidia|geforce|rtx|radeon (rx|pro)|apple m|arc\(?/i.test(chip) && !/intel\(r\) (u?hd|iris)/i.test(chip);
  guess = slowDriver() ? 0 : window.matchMedia("(pointer: coarse)").matches || !strong ? 4 : 5;
  return guess;
}
/** The browser is drawing without the graphics chip at all. Nothing 3D is smooth like that. */
export const slowDriver = () => /swiftshader|basic render|llvmpipe|software/i.test(chip);

function read(key: string): number | null {
  const [level, at] = (localStorage.getItem(key) ?? "").split("@").map(Number);
  return at && Date.now() - at < FORGET ? level || 0 : null;
}
/** As high as this device may go: what its chip should manage, and below anything that made it drop the picture. */
function ceiling(): number {
  try { return Math.max(0, Math.min(likely(), read(FELL) ?? Infinity)); } catch { return likely(); }
}
function levelOf(): number {
  const most = ceiling();
  try {
    const level = read(KEY);
    if (level !== null) return Math.max(slowDriver() ? 0 : 1, Math.min(most, level));
  } catch { /* private mode: it starts from the top every time */ }
  return most;
}
function keep(level: number) {
  try { localStorage.setItem(KEY, `${level}@${Date.now()}`); } catch { /* as above */ }
}

/**
 * Whether it is too early for another frame. Screens that refresh 120 or 165
 * times a second would have a laptop draw every one of them, for nothing but
 * heat. One of 90 draws them all: every other one would only be 45.
 */
export const early = (now: number, last: number) => now - last < 9.5;

/** What was learnt about this device since the page was opened: as high as is worth trying, and whether drawing less ever helped. */
let roof = Infinity;
let capped = false;

/** Watches how long frames take, and says when to draw less, or more. */
export class Pace {
  private level = levelOf();
  private seen = 0;
  private late = 0;
  private sum = 0;
  private skip = 30;
  private good = 0;
  /** Where it was, and how slow, before it started stepping down. */
  private from: { level: number; each: number } | null = null;
  get quality(): Power { return STEPS[this.level].quality; }
  ratio(w: number, h: number) {
    const s = STEPS[this.level];
    return Math.min(window.devicePixelRatio || 1, s.ratio, Math.sqrt(s.most / Math.max(1, w * h)));
  }
  private to(level: number) {
    this.level = level;
    this.skip = 12;
    this.good = 0;
    keep(level);
    return true;
  }
  /** Whether it just changed. */
  tick(dt: number): boolean {
    // The first few after a change are always slow, and a tab that was away is not slow at all.
    if (this.skip > 0) { this.skip -= 1; return false; }
    // Extras are worth 60 a second. Sharpness is not given up for anything over 40.
    const slow = this.level > PLAIN ? 0.0205 : 0.0255;
    if (dt >= 0.1) { this.skip = 3; this.late += 4; this.seen += 4; this.sum += 0.1 * 4; }
    else { this.seen += 1; this.sum += dt; if (dt > slow) this.late += 1; }
    if (this.seen < 45 && this.sum < 0.8) return false;
    const share = this.late / this.seen, each = this.sum / this.seen;
    this.seen = this.late = this.sum = 0;
    if (share <= 0.3) {
      this.from = null;
      this.good = share < 0.08 ? this.good + 1 : 0;
      // Ten calm stretches in a row: there is room for more.
      if (this.good < 10 || this.level >= Math.min(ceiling(), roof)) return false;
      return this.to(this.level + 1);
    }
    this.good = 0;
    if (capped) return false;
    this.from ??= { level: this.level, each };
    const bottom = slowDriver() ? 0 : 1;
    if (this.level > bottom) {
      roof = Math.min(roof, this.level - 1);
      return this.to(Math.max(bottom, this.level - (each > 0.045 ? 2 : 1)));
    }
    if (each < this.from.each * 0.88) return false;
    // All the way down, and no faster for it: a phone saving its battery, or
    // something else that holds it back. Then it may as well be sharp.
    const { level } = this.from;
    this.from = null;
    if (level === this.level) return false;
    capped = true;
    roof = level;
    return this.to(level);
  }
}

/**
 * Builds every effect there is before it is needed, without holding the page
 * up. Left alone, the first punch of a fight is when the sparks get built, in
 * the middle of a frame, and on Windows that can take a good part of a second.
 */
export async function warm(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  // What is drawn goes through a picture of its own first, and is built differently for it.
  const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const was = r.getRenderTarget();
  r.setRenderTarget(t);
  const built = r.compileAsync(scene, camera);
  r.setRenderTarget(was);
  await built.catch(() => undefined);
  t.dispose();
}

/** For a screenshot: what drew it, how hard it was trying, and what the browser had to say. */
let said = "";
export const whatHappened = () => [chip, `level ${levelOf()}`, said].filter(Boolean).join(" · ");

/** Whether the browser lets this page draw at all right now. */
function allowed(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch { return false; }
}

/**
 * Notices when the picture is gone and asks for it again. After a crash,
 * browsers refuse to draw for a page for a while, a couple of minutes at the
 * worst, so it loads the page afresh once and then keeps asking, and the game
 * comes back by itself. `giveUp` only says what is going on meanwhile.
 */
export function makeRescue(again: () => void, giveUp: () => void) {
  let fails = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const wait = (ms: number, fn: () => void) => { clearTimeout(timer); if (!stopped) timer = setTimeout(fn, ms); };
  const afresh = () => {
    try {
      if (Date.now() - Number(sessionStorage.getItem(SOON) ?? 0) < 5 * 60_000) return false;
      sessionStorage.setItem(SOON, String(Date.now()));
      location.reload();
      return true;
    } catch { return false; /* no memory of having tried: keep asking instead */ }
  };
  let refused = 0;
  const ask = () => {
    if (document.hidden) return wait(1000, ask);
    if (allowed()) { refused = 0; return again(); }
    refused += 1;
    giveUp();
    if (refused === 4 && afresh()) return;
    wait(3000, ask);
  };
  const retry = () => {
    fails += 1;
    if (fails > 3) { if (afresh()) return; giveUp(); }
    wait(fails > 3 ? 5000 : 500 * fails, ask);
  };
  return {
    // Refused is not the same as too heavy: nothing was drawn yet.
    failed: (e: unknown) => { said = `refused: ${e instanceof Error ? e.message.slice(0, 60) : e}`; giveUp(); retry(); },
    /** Watches a canvas. Returns how to stop. */
    watch(canvas: HTMLCanvasElement) {
      const from = Date.now();
      const lost = (e: Event) => {
        e.preventDefault();
        said = `lost after ${Math.round((Date.now() - from) / 1000)}s`;
        // A phone takes the picture from a page nobody is looking at. That says nothing about how heavy it was.
        if (!document.hidden) {
          const level = levelOf();
          keep(Math.max(1, level - 2));
          try { localStorage.setItem(FELL, `${Math.max(1, level - 1)}@${Date.now()}`); } catch { /* it may try that again, then */ }
        }
        retry();
      };
      canvas.addEventListener("webglcontextlost", lost);
      const calm = setTimeout(() => { fails = 0; }, 30_000);
      return () => { canvas.removeEventListener("webglcontextlost", lost); clearTimeout(calm); };
    },
    start: () => { stopped = false; },
    stop: () => { stopped = true; clearTimeout(timer); },
  };
}
