import * as THREE from "three";
import { Shape } from "../race/models";

/*
 * Lulu. Black, extremely fluffy, white from under her chin down to her belly,
 * comes when she is called.
 * Nose along +x. Fur is tufts: a few hundred little spikes per part, combed
 * towards the tail, dark at the root and a touch lighter at the tip.
 */

const { sin, cos, abs, max, min, PI } = Math;
const UP = new THREE.Vector3(0, 1, 0);
const FUR = [0x0b0a10, 0x100e16, 0x15121c, 0x1c1824];
const BIB = [0xf4efe8, 0xffffff, 0xe6dfd8, 0xfbf7f2];

type Blob = { at: [number, number, number]; r: [number, number, number]; n: number; long: number; comb: [number, number, number]; /** Which way out of the blob the fur is white. */ white?: (p: THREE.Vector3) => boolean };

function fluff(s: Shape, blobs: Blob[], seed = 1) {
  let k = seed;
  const rnd = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
  for (const { at, r, n, long, comb, white } of blobs) {
    s.ball(1, at[0], at[1], at[2], FUR[0], { sx: r[0], sy: r[1], sz: r[2] });
    const flow = new THREE.Vector3(...comb);
    for (let i = 0; i < n; i += 1) {
      const y = 1 - ((i + 0.5) / n) * 2, a = i * 2.39996, q = Math.sqrt(1 - y * y);
      const p = new THREE.Vector3(cos(a) * q, y, sin(a) * q);
      const pale = white?.(p);
      const out = p.clone().divide(new THREE.Vector3(...r)).normalize().multiplyScalar(0.42).add(flow).normalize();
      out.x += (rnd() - 0.5) * 0.34; out.y += (rnd() - 0.5) * 0.34; out.z += (rnd() - 0.5) * 0.34;
      const l = long * (0.7 + rnd() * 0.7);
      const g = new THREE.ConeGeometry((pale ? 0.017 : 0.011) + rnd() * 0.008, l, 3, 1, true);
      g.translate(0, l * 0.36, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, out.normalize()));
      s.add(g, at[0] + p.x * r[0], at[1] + p.y * r[1], at[2] + p.z * r[2], (pale ? BIB : FUR)[Math.floor(rnd() * 4)]);
    }
  }
  return s;
}

export type CatPose = {
  /** How far through the gallop, in radians, and how much of it there is. */
  ph?: number; run?: number;
  /** Down on her haunches. */
  sit?: number;
  /** Hanging on with everything she has, and which paw is swinging. */
  cling?: number; claw?: number;
  /** Nose up, head turned to the front row. */
  nod?: number; look?: number;
  open?: boolean;
};

export class Cat {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private jaw: THREE.Mesh;
  private tail: THREE.Group[] = [];
  private legs: { up: THREE.Group; low: THREE.Group; front: boolean; side: number }[] = [];
  private junk: THREE.BufferGeometry[] = [];

  private coat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });

  constructor(paint: THREE.Material) {
    const mesh = (s: Shape, to: THREE.Object3D, mat: THREE.Material = this.coat) => {
      const m = new THREE.Mesh(s.done(), mat);
      m.castShadow = true; m.frustumCulled = false;
      this.junk.push(m.geometry);
      to.add(m);
      return m;
    };
    this.root.rotation.order = "YXZ";
    this.root.visible = false;
    this.root.add(this.body);
    // Turned about her hips, so she can sit down.
    this.body.position.set(-0.22, 0.36, 0);
    mesh(fluff(new Shape(), [
      { at: [0.24, 0.0, 0], r: [0.3, 0.15, 0.135], n: 714, long: 0.094, comb: [-0.9, -0.25, 0], white: (p) => p.y < -0.6 },
      { at: [0.02, 0.0, 0], r: [0.17, 0.165, 0.15], n: 442, long: 0.101, comb: [-0.9, -0.3, 0], white: (p) => p.y < -0.72 && p.x > -0.2 },
      { at: [0.47, 0.05, 0], r: [0.14, 0.16, 0.13], n: 640, long: 0.115, comb: [-0.35, -0.7, 0], white: (p) => Math.abs(p.z) < 0.62 && p.x > -0.35 && p.y < 0.75 && p.x - p.y > 0.1 },
    ], 7), this.body);

    this.head.position.set(0.6, 0.2, 0);
    this.body.add(this.head);
    const h = fluff(new Shape(), [
      { at: [0.03, 0.02, 0], r: [0.13, 0.125, 0.145], n: 391, long: 0.05, comb: [-0.9, 0.1, 0], white: (p) => p.y < -0.5 && Math.abs(p.z) < 0.6 },
      { at: [-0.02, -0.04, 0.1], r: [0.06, 0.07, 0.05], n: 102, long: 0.086, comb: [-0.6, -0.5, 0.7] },
      { at: [-0.02, -0.04, -0.1], r: [0.06, 0.07, 0.05], n: 102, long: 0.086, comb: [-0.6, -0.5, -0.7] },
    ], 21);
    mesh(h, this.head);
    const h2 = new Shape();
    h2.ball(0.05, 0.135, -0.03, 0.026, 0x1b1822, { sy: 0.8 }).ball(0.05, 0.135, -0.03, -0.026, 0x1b1822, { sy: 0.8 }).ball(0.017, 0.182, -0.008, 0, 0x4a2a34, { sz: 1.3, sy: 0.8 });
    for (const z of [-1, 1]) {
      h2.add(new THREE.ConeGeometry(0.066, 0.17, 4), 0.0, 0.175, z * 0.08, FUR[1], { rx: z * 0.22, ry: 0.4, sx: 0.6 });
      h2.add(new THREE.ConeGeometry(0.04, 0.12, 4), 0.022, 0.168, z * 0.082, 0x8a5262, { rx: z * 0.22, ry: 0.4, sx: 0.6 });
      h2.ball(0.046, 0.127, 0.036, z * 0.062, 0xc8e23a, { glow: 0.9, sx: 0.55 });
      h2.ball(0.034, 0.146, 0.036, z * 0.066, 0x050508, { sx: 0.4, sz: 0.5 });
      h2.ball(0.009, 0.16, 0.052, z * 0.056, 0xffffff, { glow: 2 });
      for (const a of [-0.16, 0, 0.16]) h2.cyl(0.0016, 0.0024, 0.2, 0.13, -0.028 + a * 0.12, z * 0.13, 0xf4f0ff, { rx: PI / 2 + a, ry: z * 0.2, glow: 0.5, seg: 4 });
    }
    mesh(h2, this.head, paint);
    this.jaw = mesh(new Shape().ball(0.034, 0.142, -0.066, 0, 0xc23a55, { sy: 0.9, glow: 0.15 }).add(new THREE.ConeGeometry(0.007, 0.026, 5), 0.165, -0.052, 0.018, 0xffffff, { rx: PI }).add(new THREE.ConeGeometry(0.007, 0.026, 5), 0.165, -0.052, -0.018, 0xffffff, { rx: PI }), this.head, paint);

    let last: THREE.Object3D = this.body;
    for (let i = 0; i < 6; i += 1) {
      const g = new THREE.Group();
      g.position.set(i ? -0.105 : -0.13, i ? 0 : 0.07, 0);
      const r = [0.04, 0.05, 0.058, 0.06, 0.055, 0.04][i];
      mesh(fluff(new Shape(), [{ at: [-0.05, 0, 0], r: [0.075, r, r], n: 144, long: 0.101, comb: [-0.8, 0, 0] }], 31 + i), g);
      last.add(g);
      last = g;
      this.tail.push(g);
    }
    for (const front of [true, false]) for (const side of [1, -1]) {
      const up = new THREE.Group(), low = new THREE.Group();
      up.position.set(front ? 0.44 : 0.0, -0.04, side * 0.085);
      mesh(fluff(new Shape(), [{ at: [0, -0.07, 0], r: front ? [0.055, 0.1, 0.05] : [0.09, 0.11, 0.06], n: 153, long: 0.058, comb: [-0.4, -0.7, 0] }], 41 + side), up);
      low.position.y = -0.155;
      const l = fluff(new Shape(), [{ at: [0, -0.06, 0], r: [0.036, 0.09, 0.036], n: 85, long: 0.036, comb: [-0.4, -0.8, 0] }], 51 + side).ball(0.044, 0.022, -0.142, 0, FUR[2], { sx: 1.3, sy: 0.62 });
      if (front) for (const z of [-0.02, 0, 0.02]) l.add(new THREE.ConeGeometry(0.005, 0.03, 4), 0.082, -0.148, z, 0xfff4e4, { rz: -PI / 2 - 0.3, glow: 0.7 });
      mesh(l, low);
      up.add(low);
      this.body.add(up);
      this.legs.push({ up, low, front, side });
    }
  }

  pose(time: number, p: CatPose) {
    const { ph = 0, run = 0, sit = 0, cling = 0, claw = 0, nod = 0, look = 0 } = p;
    const stand = 1 - max(run, sit, cling);
    this.body.rotation.z = run * sin(ph + 0.6) * 0.16 + sit * 0.88;
    this.body.position.y = 0.36 + run * (sin(ph) * 0.05 + 0.02) - sit * 0.19;
    this.head.rotation.set(0, look, nod - sit * 0.8 - run * sin(ph + 0.6) * 0.12 - cling * 0.25);
    this.jaw.visible = Boolean(p.open);
    this.tail.forEach((g, i) => {
      g.rotation.z = -(i ? 0.12 : 0.5) * run + sin(ph - i * 0.6) * 0.12 * run - (i ? 0.26 : 0.7) * stand - (i ? 0.28 : -0.15) * sit - (i ? 0.2 : 0.4) * cling;
      g.rotation.y = sin(time * (cling ? 9 : 2.4) - i * 0.7) * (0.12 + sit * 0.12 + cling * 0.1);
    });
    for (const { up, low, front, side } of this.legs) {
      const a = ph + (front ? 0 : 2.5) + side * 0.22;
      const r = sin(a) * 0.95;
      const bend = max(0, cos(a)) * 1.3;
      const swipe = max(0, sin(claw + (side > 0 ? 0 : PI)));
      // Forward is positive. Front knees fold back, hind ones forward.
      up.rotation.z = run * r + sit * (front ? -0.72 : 0.55) + cling * (front ? 1.05 + swipe * 0.7 : 0.55 + abs(sin(claw * 0.7 + side)) * 0.4);
      low.rotation.z = (front ? -1 : 1) * run * bend + sit * (front ? -0.12 : -1.35) + cling * (front ? 0.45 - swipe * 0.9 : -0.5) + (front ? 0 : -0.1) * min(1, stand);
    }
  }

  dispose() {
    this.junk.forEach((g) => g.dispose());
    this.coat.dispose();
  }
}
