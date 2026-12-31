import * as THREE from "three";
import { SCALE } from "@/lib/play/race/cast";
import type { Rig } from "./people";

/*
 * How real people move. Every clip in moves.bin is a recording of a person,
 * put onto our skeleton: sprinters, boxers, karateka, somebody on the phone.
 *
 * The data used in this project was obtained from mocap.cs.cmu.edu. The
 * database was created with funding from NSF EIA-0196217. (Free to use.)
 *
 * A frame is 17 joints as three shorts each (the fourth part of a unit
 * quaternion follows from the others), where the hips are in millimetres, and
 * which feet are on the ground.
 */

const BONES = ["hips", "spine", "chest", "neck", "head", "armL", "foreL", "handL", "armR", "foreR", "handR", "legL", "shinL", "footL", "legR", "shinR", "footR"] as const;
type Name = (typeof BONES)[number];
const N = BONES.length;
const WIDE = N * 3 + 4;

type Clip = { n: string; at: number; f: number; k: "gait" | "hold" | "once"; marks?: [number, number, number]; len?: number; sec?: number; fps?: number; hit?: number };
let clips: Map<string, Clip> | null = null;
let data: Int16Array;
let stands = 1;
let coming: Promise<void> | null = null;

export function loadMoves(): Promise<void> {
  coming ??= fetch("/play/race/moves.bin?2")
    .then((r) => { if (!r.ok) throw new Error("moves"); return r.arrayBuffer(); })
    .then((b) => {
      const n = new DataView(b).getUint32(0, true);
      const head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as { hip: number; clips: Clip[] };
      data = new Int16Array(b, 4 + n);
      stands = head.hip;
      clips = new Map(head.clips.map((c) => [c.n, c]));
    })
    .catch(() => { coming = null; });
  return coming;
}
export const clipOf = (n: string) => clips?.get(n);

/** One moment of somebody's movement, ready to be put on. */
export type Frame = { q: THREE.Quaternion[]; hip: THREE.Vector3; down: [boolean, boolean] };
export const frame = (): Frame => ({ q: BONES.map(() => new THREE.Quaternion()), hip: new THREE.Vector3(), down: [false, false] });

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
const { sqrt, max, min, floor, PI } = Math;
function read(at: number, j: number, out: THREE.Quaternion) {
  const i = at + j * 3;
  const x = data[i] / 32767, y = data[i + 1] / 32767, z = data[i + 2] / 32767;
  return out.set(x, y, z, sqrt(max(0, 1 - x * x - y * y - z * z)));
}
const SWAP = [0, 1, 2, 3, 4, 8, 9, 10, 5, 6, 7, 14, 15, 16, 11, 12, 13];

/** `u` runs from 0 to 1 over the clip. `flip` swaps left for right. */
export function sample(name: string, u: number, out: Frame, flip = false): boolean {
  const c = clips?.get(name);
  if (!c) return false;
  const loop = c.k === "gait";
  const x = loop ? (((u % 1) + 1) % 1) * c.f : max(0, min(1, u)) * (c.f - 1);
  const i = floor(x) % c.f, k = x - floor(x);
  const n = loop ? (i + 1) % c.f : min(c.f - 1, i + 1);
  const A = c.at + i * WIDE, B = c.at + n * WIDE;
  for (let j = 0; j < N; j += 1) {
    const s = flip ? SWAP[j] : j;
    read(A, s, qa).slerp(read(B, s, qb), k);
    if (flip) qa.set(qa.x, -qa.y, -qa.z, qa.w);
    out.q[j].copy(qa);
  }
  const h = N * 3;
  out.hip.set(data[A + h] + (data[B + h] - data[A + h]) * k, data[A + h + 1] + (data[B + h + 1] - data[A + h + 1]) * k, data[A + h + 2] + (data[B + h + 2] - data[A + h + 2]) * k).multiplyScalar(0.001);
  if (flip) out.hip.x *= -1;
  const d = data[(k < 0.5 ? A : B) + h + 3];
  out.down[flip ? 1 : 0] = (d & 1) > 0;
  out.down[flip ? 0 : 1] = (d & 2) > 0;
  return true;
}

export function blend(a: Frame, b: Frame, k: number) {
  if (k <= 0) return;
  for (let j = 0; j < N; j += 1) a.q[j].slerp(b.q[j], k);
  a.hip.lerp(b.hip, k);
  if (k > 0.5) a.down = [...b.down];
}

/*
 * Stride warping. A recorded runner covers a couple of metres a step and ours
 * may have to cover more. The foot can only stay put for as long as the leg
 * reaches, so at speed it spends less of the cycle on the ground and more of
 * it in the air, exactly as sprinters do, and nothing slides.
 */
export function stride(name: string, phase: number, cycle: number, tall: number): number {
  const c = clips?.get(name);
  if (!c?.marks || !c.len) return phase;
  const [lo, rl, ro] = c.marks;
  const p = ((phase % 1) + 1) % 1;
  if (ro > 1 || lo > rl) return p;
  const k = min(1, (c.len * SCALE * tall) / max(0.1, cycle));
  const seg = (x: number, a: number, b: number, a2: number, b2: number) => a2 + ((x - a) / (b - a)) * (b2 - a2);
  const l2 = lo * k, r2 = rl + (ro - rl) * k;
  return p < l2 ? seg(p, 0, l2, 0, lo) : p < rl ? seg(p, l2, rl, lo, rl) : p < r2 ? seg(p, rl, r2, rl, ro) : seg(p, r2, 1, ro, 1);
}
/** How far one whole cycle carries somebody this tall. */
export const cycleOf = (name: string, tall: number) => (clips?.get(name)?.len ?? 1.4) * SCALE * tall;
/** Stances are played there and back, so they never jump. */
export function sway(name: string, time: number, pace = 1): number {
  const c = clips?.get(name);
  if (!c?.fps) return 0;
  // He gets bored and crouches after a while. We only want him while he stands.
  const some = name === "w_easy" ? 0.13 : 1;
  const long = max(2.2, ((c.f - 1) / c.fps) * some) / pace;
  return some * (0.5 - 0.5 * Math.cos((time / long) * PI));
}

/** Which parts of somebody take the recording, and how much. */
export type Parts = { legs?: number; trunk?: number; head?: number; armL?: number; armR?: number };
const OF: Record<Name, keyof Parts> = { hips: "legs", spine: "trunk", chest: "trunk", neck: "head", head: "head", armL: "armL", foreL: "armL", handL: "armL", armR: "armR", foreR: "armR", handR: "armR", legL: "legs", shinL: "legs", footL: "legs", legR: "legs", shinR: "legs", footR: "legs" };

/** Puts it on over whatever pose is there. Returns how far the hips are from where the body stands. */
export function put(rig: Rig, f: Frame, p: Parts, out: THREE.Vector3) {
  const b = rig.bones!;
  const legs = p.legs ?? 1;
  BONES.forEach((n, j) => {
    const w = p[OF[n]] ?? 1;
    if (w > 0) b[n].quaternion.slerp(f.q[j], w);
  });
  const k = rig.hipY / stands;
  b.hips.position.y += (f.hip.y * k - b.hips.position.y) * legs;
  return out.set(f.hip.x * k * legs, 0, f.hip.z * k * legs);
}
