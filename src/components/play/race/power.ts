import * as THREE from "three";

/**
 * How much a device is asked to draw. Being smooth comes before being pretty:
 * everybody starts at what their graphics chip should manage, steps down
 * within a second or so if it does not, and starts there the next time.
 */
export type Power = 0 | 1 | 2;
/** `most`: as many pixels as are ever drawn, however big the screen. */
const STEPS: { quality: Power; ratio: number; most: number }[] = [
  { quality: 0, ratio: 0.55, most: 0.5e6 },
  { quality: 0, ratio: 0.8, most: 0.9e6 },
  { quality: 0, ratio: 1, most: 1.5e6 },
  { quality: 1, ratio: 1.4, most: 2.1e6 },
  { quality: 2, ratio: 2, most: 3.7e6 },
];
/** Smoothing inside the graphics chip costs four times the memory, so only the strongest get it. */
export const SAMPLES: Record<Power, number> = { 0: 0, 1: 0, 2: 4 };

const KEY = "play:power";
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
  guess = slowDriver() ? 0 : window.matchMedia("(pointer: coarse)").matches || !strong ? 3 : 4;
  return guess;
}
/** The browser is drawing without the graphics chip at all. Nothing 3D is smooth like that. */
export const slowDriver = () => /swiftshader|basic render|llvmpipe|software/i.test(chip);

function levelOf(): number {
  const most = likely();
  try {
    const [level, at] = (localStorage.getItem(KEY) ?? "").split("@").map(Number);
    if (at && Date.now() - at < FORGET) return Math.max(0, Math.min(most, level || 0));
  } catch { /* private mode: it starts from the top every time */ }
  return most;
}
function keep(level: number) {
  try { localStorage.setItem(KEY, `${level}@${Date.now()}`); } catch { /* as above */ }
}

/**
 * Whether it is too early for another frame. Screens that refresh 120 or 165
 * times a second would have a laptop draw every one of them, for nothing but heat.
 */
export const early = (now: number, last: number) => now - last < 12.9;

/** Watches how long frames take, and says when to draw less. */
export class Pace {
  private level = levelOf();
  private seen = 0;
  private late = 0;
  private sum = 0;
  private skip = 30;
  get quality(): Power { return STEPS[this.level].quality; }
  ratio(w: number, h: number) {
    const s = STEPS[this.level];
    return Math.min(window.devicePixelRatio || 1, s.ratio, Math.sqrt(s.most / Math.max(1, w * h)));
  }
  /** Whether it just stepped down. */
  tick(dt: number): boolean {
    if (this.level === 0) return false;
    // The first few after a change are always slow, and a tab that was away is not slow at all.
    if (this.skip > 0) { this.skip -= 1; return false; }
    if (dt >= 0.1) { this.skip = 3; this.late += 4; this.seen += 4; this.sum += 0.1 * 4; }
    else { this.seen += 1; this.sum += dt; if (dt > 0.0205) this.late += 1; }
    if (this.seen < 45 && this.sum < 0.8) return false;
    const bad = this.late / this.seen > 0.3, awful = this.sum / this.seen > 0.045;
    this.seen = this.late = this.sum = 0;
    if (!bad) return false;
    this.level = Math.max(0, this.level - (awful ? 2 : 1));
    this.skip = 12;
    keep(this.level);
    return true;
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

/**
 * Notices when the picture is gone and asks for it again. Browsers may refuse
 * to draw for a page that has dropped it, until that page is loaded afresh: the
 * game remembers where it was, so that is done once, and then it is up to them.
 */
export function makeRescue(again: () => void, giveUp: () => void) {
  let fails = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const retry = () => {
    fails += 1;
    keep(Math.max(0, levelOf() - 2));
    clearTimeout(timer);
    if (fails <= 3) { timer = setTimeout(again, 500 * fails); return; }
    try {
      if (Date.now() - Number(sessionStorage.getItem(SOON) ?? 0) > 60_000) {
        sessionStorage.setItem(SOON, String(Date.now()));
        location.reload();
        return;
      }
    } catch { /* no memory of having tried: ask instead */ }
    giveUp();
  };
  return {
    failed: (e: unknown) => { said = `${said} refused: ${e instanceof Error ? e.message.slice(0, 60) : e}`.trim(); retry(); },
    /** Watches a canvas. Returns how to stop. */
    watch(canvas: HTMLCanvasElement) {
      const from = Date.now();
      const lost = (e: Event) => { e.preventDefault(); said = `lost after ${Math.round((Date.now() - from) / 1000)}s`; retry(); };
      canvas.addEventListener("webglcontextlost", lost);
      const calm = setTimeout(() => { fails = 0; }, 30_000);
      return () => { canvas.removeEventListener("webglcontextlost", lost); clearTimeout(calm); };
    },
    stop: () => clearTimeout(timer),
  };
}
