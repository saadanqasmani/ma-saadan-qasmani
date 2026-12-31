import * as THREE from "three";

/**
 * How much a device is asked to draw. A phone that runs out of graphics memory
 * drops the whole picture, so phones start lighter than laptops, and a device
 * that has dropped it once is asked for less from then on.
 */
export type Power = 0 | 1 | 2;
const KEY = "play:power";
const SOON = "play:power-reload";

export const RATIO: Record<Power, number> = { 0: 1, 1: 1.6, 2: 2 };
/** Smoothing inside the graphics chip costs four times the memory. A phone's pixels are small enough without it. */
export const SAMPLES: Record<Power, number> = { 0: 0, 1: 0, 2: 4 };

export function powerOf(): Power {
  const most: Power = window.matchMedia("(pointer: coarse)").matches ? 1 : 2;
  try {
    const kept = localStorage.getItem(KEY);
    return kept === null ? most : (Math.max(0, Math.min(most, Number(kept) || 0)) as Power);
  } catch {
    return most;
  }
}
/**
 * Builds every effect there is before it is needed. Left alone, the first
 * punch of a fight is when the sparks get built, in the middle of a frame.
 */
export function warm(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  // What is drawn goes through a picture of its own first, and is built differently for it.
  const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const was = r.getRenderTarget();
  r.setRenderTarget(t);
  r.compile(scene, camera);
  r.setRenderTarget(was);
  t.dispose();
}

/** For a screenshot: what drew it, how hard it was trying, and what the browser had to say. */
let said = "";
let chip = "";
export const whatHappened = () => [chip, `power ${powerOf()}`, said].filter(Boolean).join(" · ");
function lower() {
  try { localStorage.setItem(KEY, String(Math.max(0, powerOf() - 1))); } catch { /* private mode: it starts from the top next time */ }
}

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
    lower();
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
      const gl = canvas.getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      if (gl && info) chip = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)).slice(0, 60);
      const calm = setTimeout(() => { fails = 0; }, 30_000);
      return () => { canvas.removeEventListener("webglcontextlost", lost); clearTimeout(calm); };
    },
    stop: () => clearTimeout(timer),
  };
}
