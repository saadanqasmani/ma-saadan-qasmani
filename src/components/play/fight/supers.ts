import * as THREE from "three";
import { castOf, SCALE, type Look } from "@/lib/play/race/cast";
import type { Mood } from "@/lib/play/race/moods";
import { specialsOf } from "@/lib/play/fight/rules";
import { Shape } from "../race/models";
import { buildRig, type Rig } from "../race/people";
import type { Special } from "./engine";
import { sway } from "../race/moves";
import type { Drive } from "../race/motion";
import { Cat } from "./lulu";
import { applyPose, LYING, poseFrom, type Q, type Show } from "./poses";

/*
 * The specials, as theatre: for any second of the scene, where both of
 * them are, what they are doing, and which props are out.
 */

/** `pose` is LYING once they are down: physics does the falling. */
export type Act = { pose: Q; real?: Show["real"]; x?: number; y?: number; z?: number; snap?: number; mood?: Mood; reach?: Drive["reach"] };
export type Fx = {
  puff: (x: number, y: number, z: number, c: number, s: number, life: number, v?: [number, number, number], grow?: number) => void;
  spark: (x: number, y: number, z: number, c: number, n: number, speed?: number, size?: number) => void;
  star: (x: number, y: number, z: number, vx: number, vy: number, s?: number) => void;
  ring: (x: number, y: number, z: number, c: number, size: number) => void;
  shake: (k: number) => void;
};

const ASKER: Look = { id: "asker", rests: "fierce", name: "Asker", line: "", tall: 1.88 };
/** Somebody else it is being done to, further back: where they are, and how far from the front row. */
export type Guest = { rig: Rig; x: number; z: number };
/** Half a plate, and how far round towards themselves people hold it. */
const PLATE = 0.3;
const GRIP = 0.4;
type Hand = "handL" | "handR";
/** How much bigger two of him are. */
const GIANT = 1.5;
/** What catches fire, in order. */
const PARTS = ["head", "chest", "armL", "armR", "spine", "hips", "foreR", "legL", "legR", "shinL", "shinR"] as const;
const RAINBOW = [0xff2d55, 0xff8a1e, 0xffe02e, 0x3ddc5b, 0x2da8ff, 0x7a4dff, 0xff5ad1];
const { sin, cos, abs, min, max, sqrt, PI } = Math;
const step = (a: number, b: number, x: number) => { const v = max(0, min(1, (x - a) / (b - a))); return v * v * (3 - 2 * v); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const FOLD: Q = { aL: 0.95, aR: 0.95, eL: 1.75, eR: 1.75, hL: -1.15, hR: -1.15 };
const HURT: Q = { bow: -0.4, nod: -0.5, aL: 0.6, aR: 0.6, oL: 0.8, oR: 0.8, eL: 0.8, eR: 0.8, lL: 0.4, lR: -0.4, kL: -0.4, kR: -0.4 };
const SCARED: Q = { bow: -0.15, aL: 1.5, aR: 1.5, eL: 1.3, eR: 1.3, oL: 0.3, oR: 0.3, lL: 0.2, lR: -0.3, kL: -0.4, kR: -0.3, nod: 0.05 };
const JAB = (l: boolean): Q => ({ twist: l ? -0.6 : 0.6, bow: 0.2, aL: l ? 1.55 : 0.9, eL: l ? 0.05 : 2, aR: l ? 0.9 : 1.55, eR: l ? 2 : 0.05, lL: 0.6, kL: -0.5, lR: -0.5, kR: -0.2 });

function words(text: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.textAlign = "center"; g.textBaseline = "middle";
  draw(g);
  if (text) g.fillText(text, w / 2, h / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const bands = (g: CanvasRenderingContext2D, list: [string, number, number][]) => list.forEach(([c, y, h]) => { g.fillStyle = c; g.fillRect(0, y * 256, 384, h * 256 + 1); });
/** Green, white and black, with three red stars. */
function syria(g: CanvasRenderingContext2D) {
  bands(g, [["#007a3d", 0, 1 / 3], ["#d9d6d0", 1 / 3, 1 / 3], ["#101010", 2 / 3, 1 / 3]]);
  g.fillStyle = "#ce1126";
  for (const x of [96, 192, 288]) {
    g.beginPath();
    for (let i = 0; i < 10; i += 1) { const r = i % 2 ? 12.5 : 32, a = (i / 10) * PI * 2 - PI / 2; g.lineTo(x + cos(a) * r, 129 + sin(a) * r); }
    g.fill();
  }
}
function spain(g: CanvasRenderingContext2D) {
  bands(g, [["#aa151b", 0, 0.25], ["#f1bf00", 0.25, 0.5], ["#aa151b", 0.75, 0.25]]);
}

export class Supers {
  private pair: { twin: Rig; both: Rig; frame: THREE.Group } | null = null;
  private cloths: Record<string, THREE.Mesh> = {};
  private group = new THREE.Group();
  private things: Record<string, THREE.Object3D> = {};
  private junk: { dispose(): void }[] = [];
  private boys: Rig[] = [];
  private guns: THREE.Object3D[] = [];
  private flashes: THREE.Mesh[] = [];
  private tracers: THREE.Mesh[] = [];
  private beams: THREE.Mesh[] = [];
  private scarf!: THREE.Mesh;
  private once = new Set<string>();
  private was: Special | null = null;
  private slideT!: THREE.CanvasTexture;
  private slideG!: CanvasRenderingContext2D;
  private slideN = -1;
  private rice!: THREE.Mesh;
  private flames: THREE.Sprite[] = [];
  private lulu: Cat | null = null;
  private friend: Rig | null = null;
  /** Aasiya's other half, for when somebody has laid a hand on her. */
  private beau: Rig | null = null;
  /** For when he cooks for the whole room: a plate, what is on it, and a fire, each. */
  private plates: { plate: THREE.Object3D; rice: THREE.Object3D; fire: THREE.Sprite[] }[] = [];
  private slashes: THREE.Mesh[] = [];
  private rain: THREE.Mesh[] = [];
  private late: (() => void) | null = null;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  /** Where it left the hand. */
  private from = new THREE.Vector3();

  constructor(scene: THREE.Scene, private paint: THREE.Material, looks: string[], private fx: Fx) {
    scene.add(this.group);
    const all = new Set(looks.flatMap((l) => [l, ...specialsOf(l)]));
    const has = (id: string) => all.has(id);
    const make = (name: string, s: Shape) => {
      const m = new THREE.Mesh(s.done(), this.paint);
      m.castShadow = true; m.visible = false; m.frustumCulled = false;
      this.junk.push(m.geometry);
      this.things[name] = m;
      this.group.add(m);
      return m;
    };
    if (has("saddy")) {
      make("chair", new Shape().box(0.8, 0.09, 0.75, 0, 0.62, 0, 0x8a4a22).box(0.09, 0.95, 0.75, 0.4, 1.1, 0, 0x8a4a22).box(0.07, 0.62, 0.07, -0.34, 0.31, 0.32, 0x5a2c14).box(0.07, 0.62, 0.07, -0.34, 0.31, -0.32, 0x5a2c14).box(0.07, 0.62, 0.07, 0.38, 0.31, 0.32, 0x5a2c14).box(0.07, 0.62, 0.07, 0.38, 0.31, -0.32, 0x5a2c14));
      // Top, legs, a notebook nobody is going to write in, and a pencil.
      make("desk", new Shape().box(0.62, 0.07, 1.25, 0, 0.98, 0, 0xb5753a).box(0.56, 0.14, 1.1, 0.02, 0.88, 0, 0x8a4a22).box(0.06, 0.95, 0.06, -0.26, 0.475, 0.56, 0x4a4a55, { glow: -0.6 }).box(0.06, 0.95, 0.06, -0.26, 0.475, -0.56, 0x4a4a55, { glow: -0.6 }).box(0.06, 0.95, 0.06, 0.26, 0.475, 0.56, 0x4a4a55, { glow: -0.6 }).box(0.06, 0.95, 0.06, 0.26, 0.475, -0.56, 0x4a4a55, { glow: -0.6 }).box(0.3, 0.02, 0.24, -0.1, 1.025, 0.38, 0xfff8e8, { r: 0, ry: 0.2 }).cyl(0.011, 0.011, 0.2, -0.1, 1.045, 0.4, 0xffc12e, { rx: PI / 2, ry: 0.7 }));
      // A plate, what is on it, the pot it came out of, and the spoon.
      make("plate", new Shape().lathe([[0.001, -0.035], [0.17, -0.035], [0.23, -0.02], [PLATE, 0.03], [PLATE - 0.012, 0.04], [0.22, -0.002], [0.001, -0.012]], 0, 0, 0, 0xf8f2e4, { seg: 36 }).ring(PLATE - 0.01, 0.009, 0, 0.034, 0, 0x2d6fd0, { rx: PI / 2, seg: 36 }));
      const heap = (R: number, h: number, n: number) => {
        const q = new Shape().ball(R, 0, 0, 0, 0xf5b02e, { sy: h / R, glow: 0.12, seg: 20 });
        for (let i = 0; i < n; i += 1) { const a = i * 2.4, k = R * 0.96 * Math.sqrt(i / n), y = h * Math.sqrt(max(0, 1 - (k / R) ** 2)); q.cap(0.008, 0.036, cos(a) * k, y, sin(a) * k, [0xfff6dc, 0xffe9b0, 0xff8a1a][i % 3], { rx: a * 3, rz: a * 2, seg: 5, glow: 0.12 }); }
        return q;
      };
      const rice = heap(0.21, 0.1, 90).ball(0.06, 0.06, 0.09, 0.05, 0x8a4320, { sy: 0.75 }).ball(0.05, -0.08, 0.085, -0.02, 0x7a3818, { sy: 0.8 }).ball(0.045, 0.0, 0.085, -0.1, 0x9c4f26).cap(0.013, 0.1, -0.02, 0.115, 0.07, 0x3fae3a, { rz: 1.3, ry: 0.5, glow: 0.2 }).cap(0.013, 0.09, 0.09, 0.09, -0.06, 0xe0281a, { rz: 1.2, ry: 1.7, glow: 0.3 });
      this.rice = new THREE.Mesh(rice.done(), this.paint);
      this.junk.push(this.rice.geometry);
      this.things.plate.add(this.rice);
      make("pot", heap(0.33, 0.1, 110).lathe([[0.001, -0.34], [0.26, -0.33], [0.4, -0.2], [0.41, -0.06], [0.33, 0.02], [0.39, 0.05], [0.38, 0.065], [0.32, 0.03]], 0, 0, 0, 0xd9813f, { seg: 30, glow: -0.75 }).ring(0.415, 0.014, 0, -0.1, 0, 0xffc98a, { rx: PI / 2, seg: 30, glow: -0.8 }).cyl(0.3, 0.3, 0.05, 0, -0.38, 0, 0x2a2a30).box(0.05, 0.42, 0.05, 0.22, -0.6, 0.16, 0x2a2a30).box(0.05, 0.42, 0.05, -0.22, -0.6, 0.16, 0x2a2a30).box(0.05, 0.42, 0.05, 0, -0.6, -0.26, 0x2a2a30));
      make("ladle", new Shape().cyl(0.014, 0.014, 0.38, 0, -0.13, 0, 0xd8dce4, { glow: -0.8 }).ball(0.075, 0, -0.33, 0, 0xd8dce4, { sy: 0.6, glow: -0.8 }).ball(0.06, 0, -0.295, 0, 0xffc04a, { sy: 0.6, glow: 0.2 }));
      make("bite", new Shape().ball(0.036, 0, 0, 0, 0xffc04a, { glow: 0.2 }).cap(0.008, 0.03, 0.01, 0.028, 0, 0xfff6dc, { rz: 1 }).cap(0.008, 0.03, -0.012, 0.024, 0.01, 0xfff6dc, { rz: 2, ry: 1 }));
      // One lick of fire, soft at the edges: yellow in the middle, red where it gives up.
      const fc = document.createElement("canvas");
      fc.width = 128; fc.height = 256;
      const fg = fc.getContext("2d")!;
      for (const [w, col, k] of [[1, "255,50,8", 0.1], [0.72, "255,112,12", 0.13], [0.42, "255,205,70", 0.15]] as const) for (let y = 0; y < 46; y += 1) {
        const h = y / 46, R = 50 * w * (0.55 + 0.45 * sin(min(1, h * 2.6) * PI * 0.5)) * (1 - h) ** 0.75 + 2;
        const cx = 64 + sin(h * 5) * 9 * h, cy = 196 - h * 184 * (0.55 + w * 0.45);
        const gr = fg.createRadialGradient(cx, cy, 0, cx, cy, R);
        gr.addColorStop(0, `rgba(${col},${k})`); gr.addColorStop(1, `rgba(${col},0)`);
        fg.fillStyle = gr; fg.fillRect(0, 0, 128, 256);
      }
      const ft = new THREE.CanvasTexture(fc);
      ft.colorSpace = THREE.SRGBColorSpace;
      this.junk.push(ft);
      for (let i = 0; i < 26; i += 1) {
        const mat = new THREE.SpriteMaterial({ map: ft, color: new THREE.Color(1.9, 1.5, 1.2), transparent: true, depthWrite: false });
        const f = new THREE.Sprite(mat);
        f.center.set(0.5, 0.15); f.visible = false;
        this.junk.push(mat);
        this.flames.push(f);
        this.group.add(f);
      }
      make("book", new Shape().box(0.52, 0.13, 0.66, 0, 0, 0, 0x7a1626, { r: 0.02 }).box(0.48, 0.09, 0.62, 0.03, 0, 0, 0xfff3d8, { r: 0 }).box(0.3, 0.135, 0.06, 0, 0, 0.16, 0xffc94a, { r: 0, glow: -0.8 }));
      const c = document.createElement("canvas");
      c.width = 1024; c.height = 576;
      this.slideG = c.getContext("2d")!;
      this.slideT = new THREE.CanvasTexture(c);
      this.slideT.colorSpace = THREE.SRGBColorSpace;
      const g = new THREE.PlaneGeometry(3.7, 2.08);
      const mat = new THREE.MeshBasicMaterial({ map: this.slideT, color: new THREE.Color(0.92, 0.92, 0.92) });
      this.junk.push(this.slideT, g, mat);
      const frame = make("screen", new Shape().box(3.86, 2.24, 0.07, 0, 0, -0.05, 0x1a1420).cyl(0.04, 0.04, 2.6, -1.4, -1.2, -0.1, 0x1a1420).cyl(0.04, 0.04, 2.6, 1.4, -1.2, -0.1, 0x1a1420));
      frame.add(new THREE.Mesh(g, mat));
      make("zed", new Shape().box(0.34, 0.07, 0.07, 0, 0.17, 0, 0xffffff, { glow: 1.4 }).box(0.34, 0.07, 0.07, 0, -0.17, 0, 0xffffff, { glow: 1.4 }).box(0.44, 0.07, 0.07, 0, 0, 0, 0xffffff, { rz: 0.85, glow: 1.4 }));
      for (const n of ["zed2", "zed3"]) { const z = (this.things.zed as THREE.Mesh).clone(); this.things[n] = z; this.group.add(z); }
    }
    if (has("pleeboo")) {
// The size a camera is, on a stubby grip. The middle of the grip is the middle of the hand.
      make("camera", new Shape().cyl(0.021, 0.021, 0.13, 0, -0.01, 0, 0x26262e).box(0.15, 0.1, 0.07, 0, 0.115, 0, 0x17171c, { r: 0.014 }).cyl(0.036, 0.038, 0.06, 0, 0.115, 0.06, 0x26262e, { rx: PI / 2 }).cyl(0.028, 0.028, 0.006, 0, 0.115, 0.092, 0x4ab8ff, { rx: PI / 2, glow: 0.7 }).box(0.13, 0.08, 0.008, 0, 0.115, -0.038, 0x8fd4ff, { r: 0, glow: 0.5 }).cyl(0.014, 0.014, 0.09, 0, 0.19, 0.005, 0x3a3a42, { rx: PI / 2 }).ball(0.009, 0.055, 0.15, 0.036, 0xff2a2a, { glow: 4 }));
    }
    if (has("moses")) {
      make("phone", new Shape().box(0.1, 0.24, 0.03, 0, 0, 0, 0x14141a, { r: 0.012 }).box(0.085, 0.2, 0.008, 0, 0, 0.017, 0x7fd8ff, { r: 0, glow: 0.9 }));
      const flash = new THREE.ConeGeometry(0.17, 0.62, 7);
      flash.rotateX(PI / 2);
      const line = new THREE.BoxGeometry(1, 0.03, 0.03);
      const hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 2.6, 0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const rifle = new Shape().box(0.075, 0.13, 0.62, 0, 0, 0, 0x23241c).cyl(0.02, 0.02, 0.5, 0, 0.03, 0.52, 0x15151a, { rx: PI / 2 }).box(0.055, 0.26, 0.1, 0, -0.17, 0.12, 0x15151a, { rx: 0.25 }).box(0.055, 0.15, 0.34, 0, -0.04, -0.42, 0x5a3a20).box(0.05, 0.16, 0.07, 0, -0.13, -0.14, 0x15151a, { rx: -0.3 }).done();
      this.junk.push(flash, line, hot, rifle);
      for (let i = 0; i < 4; i += 1) {
        const r = buildRig(ASKER);
        r.root.visible = false;
        this.junk.push(r);
        this.boys.push(r);
        this.group.add(r.root);
        const gun = new THREE.Mesh(rifle, this.paint);
        gun.visible = false;
        gun.castShadow = true;
        const fl = new THREE.Mesh(flash, hot);
        fl.position.set(0, 0.03, 1.05);
        gun.add(fl);
        const tr = new THREE.Mesh(line, hot);
        tr.visible = false; tr.frustumCulled = false;
        this.group.add(gun, tr);
        this.guns.push(gun); this.flashes.push(fl); this.tracers.push(tr);
      }
    }
    if (has("nada")) {
      const g = new THREE.CylinderGeometry(0.075, 0.075, 1, 8, 24, true);
      g.rotateZ(PI / 2);
      this.junk.push(g);
      RAINBOW.forEach((c) => {
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.7), transparent: true, opacity: 0.9, depthWrite: false });
        const m = new THREE.Mesh(g, mat);
        m.visible = false; m.frustumCulled = false;
        this.junk.push(mat);
        this.beams.push(m);
        this.group.add(m);
      });
    }
    if (has("time")) {
      // His other half, and what the two of them add up to.
      const look = castOf("time");
      const twin = buildRig({ ...look, hold: undefined }, { fine: true });
      const both = buildRig({ ...look, hold: undefined }, { fine: true });
      this.pair = { twin, both, frame: new THREE.Group() };
      this.pair.frame.scale.setScalar(GIANT);
      this.pair.frame.add(both.root);
      twin.root.visible = both.root.visible = false;
      this.junk.push(twin, both);
      this.group.add(twin.root, this.pair.frame);
      make("vape", new Shape().box(0.055, 0.16, 0.035, 0, -0.02, 0, 0x1d6b5c, { r: 0.012 }).box(0.04, 0.045, 0.028, 0, 0.082, 0, 0x202028, { r: 0.008 }).cyl(0.011, 0.014, 0.05, 0, 0.125, 0, 0x101014).box(0.03, 0.05, 0.004, 0, 0, 0.019, 0x7dffd9, { r: 0, glow: 0.8 }));
      for (const [name, draw] of [["syria", syria], ["spain", spain]] as const) {
        const tex = words("", 384, 256, draw);
        const g = new THREE.PlaneGeometry(0.78, 0.52, 14, 5);
        g.translate(0.39, 0, 0);
        const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.04 });
        const pole = make(name, new Shape().cyl(0.014, 0.014, 1.05, 0, 0.36, 0, 0xd9b27a).ball(0.026, 0, 0.9, 0, 0xffc94a, { glow: -0.6 }));
        const cloth = new THREE.Mesh(g, mat);
        cloth.position.set(0.01, 0.6, 0);
        cloth.castShadow = true; cloth.frustumCulled = false;
        this.junk.push(tex, g, mat);
        this.cloths[name] = cloth;
        pole.add(cloth);
      }
    }
    if (has("lilichka")) {
      const s = new THREE.Shape();
      for (let i = 0; i < 10; i += 1) { const r = i % 2 ? 0.45 : 1; const a = (i / 10) * PI * 2 + PI / 2; if (i) s.lineTo(cos(a) * r, sin(a) * r); else s.moveTo(cos(a) * r, sin(a) * r); }
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
      g.translate(0, 0, -0.11);
      make("star", new Shape().add(g, 0, 0, 0, 0xffd45a, { glow: 0.8 }));
      for (const n of ["s0", "s1", "s2", "s3"]) { const m = (this.things.star as THREE.Mesh).clone(); m.scale.setScalar(0.24); this.things[n] = m; this.group.add(m); }
    }
    if (has("mujahid")) {
      const c = new Shape();
      for (const [x, y, z, r] of [[0, 0.05, 0, 0.32], [-0.34, -0.02, 0.05, 0.25], [0.35, -0.01, 0, 0.27], [-0.15, 0.17, -0.08, 0.25], [0.17, 0.18, 0.02, 0.24], [0.6, -0.06, 0.03, 0.16], [-0.58, -0.07, 0, 0.15]]) c.ball(r, x, y, z, 0x5b6076, { sy: 0.8, seg: 18 });
      make("cloud", c);
      const g = new THREE.CylinderGeometry(0.007, 0.007, 0.16, 5);
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 1.3, 2), transparent: true, opacity: 0.75, depthWrite: false });
      this.junk.push(g, mat);
      for (let i = 0; i < 22; i += 1) { const m = new THREE.Mesh(g, mat); m.visible = false; this.rain.push(m); this.group.add(m); }
    }
    if (has("lilichka")) {
      this.lulu = new Cat(this.paint);
      this.junk.push(this.lulu);
      this.group.add(this.lulu.root);
      // Three claws' worth of light.
      const g = new THREE.TorusGeometry(0.42, 0.012, 5, 18, 1.5);
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.6, 2.4), transparent: true, depthWrite: false });
      this.junk.push(g, mat);
      for (let i = 0; i < 3; i += 1) { const m = new THREE.Mesh(g, mat); m.visible = false; this.slashes.push(m); this.group.add(m); }
    }
    if (has("assel")) {
      ["你", "好"].forEach((t, i) => {
        const tex = words(t, 512, 512, (g) => {
          g.fillStyle = i ? "#b3101e" : "#d8182a"; g.fillRect(0, 0, 512, 512);
          g.strokeStyle = "#ffcf4a"; g.lineWidth = 26; g.strokeRect(26, 26, 460, 460);
          g.fillStyle = "#ffe27a"; g.font = "900 370px 'Noto Sans SC','PingFang SC','Microsoft YaHei','Noto Sans CJK SC',sans-serif";
        });
        const g = new THREE.BoxGeometry(1.9, 1.9, 0.75);
        const face = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.4 });
        const edge = new THREE.MeshStandardMaterial({ color: 0x8a0f1a, roughness: 0.5 });
        const m = new THREE.Mesh(g, [edge, edge, edge, edge, face, face]);
        m.castShadow = true; m.visible = false;
        this.junk.push(tex, g, face, edge);
        this.things[`ni${i}`] = m;
        this.group.add(m);
      });
    }
    if (has("aasiya")) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x1b1b22, roughness: 0.85, side: THREE.DoubleSide });
      this.scarf = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      this.scarf.visible = false; this.scarf.frustumCulled = false; this.scarf.castShadow = true;
      this.junk.push(mat, { dispose: () => this.scarf.geometry.dispose() });
      this.group.add(this.scarf);
    }
    // A picture that always faces the front row.
    const card = (name: string, w: number, h: number, size: number, draw: (g: CanvasRenderingContext2D) => void) => {
      const tex = words("", w, h, draw);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
      const q = new THREE.Sprite(mat), hold = new THREE.Group();
      q.scale.set(size, (size * h) / w, 1);
      hold.add(q); hold.visible = false;
      this.junk.push(tex, mat);
      this.things[name] = hold;
      this.group.add(hold);
    };
    const shout = (name: string, text: string, size: number, ink: string, edge = "#0a0614") => card(name, 512, 192, size, (g) => {
      g.font = "italic 900 118px 'Arial Black', Impact, sans-serif"; g.lineJoin = "round"; g.lineWidth = 30; g.strokeStyle = edge; g.strokeText(text, 256, 100, 470); g.fillStyle = ink; g.fillText(text, 256, 100, 470);
    });
    if (has("bus")) {
      // The front of it is at the origin: that is the part that matters.
      const q = new Shape().box(6.4, 1.75, 2.1, -3.2, 1.75, 0, 0xffc21e, { r: 0.14 }).box(6.42, 0.55, 2.12, -3.2, 0.72, 0, 0xc8202c, { r: 0.08 }).box(6.1, 0.14, 1.9, -3.2, 2.68, 0, 0xfff3d8, { r: 0.05 }).box(0.06, 1.05, 1.8, 0, 1.75, 0, 0x16304a, { r: 0.02, glow: 0.15 }).box(0.16, 0.2, 2.16, 0.02, 0.5, 0, 0x2a2a30);
      for (const z of [-1.06, 1.06]) for (let i = 0; i < 5; i += 1) q.box(0.95, 0.75, 0.04, -0.85 - i * 1.18, 1.95, z, 0x9fc4d8, { r: 0, glow: 0.1 });
      for (const z of [-0.78, 0.78]) q.ball(0.15, 0.02, 0.86, z, 0xfffbe0, { sx: 0.5, glow: 4 }).cyl(0.02, 0.02, 0.4, 0.12, 2.2, z * 1.45, 0x2a2a30).box(0.08, 0.26, 0.16, 0.14, 2, z * 1.45, 0x2a2a30);
      for (const x of [-1.25, -5.1]) for (const z of [-0.92, 0.92]) q.cyl(0.46, 0.46, 0.26, x, 0.46, z, 0x17171c, { rx: PI / 2, seg: 20 }).cyl(0.2, 0.2, 0.28, x, 0.46, z, 0xc8ccd4, { rx: PI / 2 });
      const bus = make("bus", q);
      const tex = words("4 AM  24/7", 512, 96, (g) => { g.fillStyle = "#120d08"; g.fillRect(0, 0, 512, 96); g.fillStyle = "#ffb52e"; g.font = "900 70px 'Courier New', monospace"; });
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.5, 1.5, 1.5) }), g = new THREE.PlaneGeometry(1.5, 0.28), w = new THREE.PlaneGeometry(2.6, 0.38);
      const front = new THREE.Mesh(g, mat), near = new THREE.Mesh(w, mat), far = new THREE.Mesh(w, mat);
      front.position.set(0.05, 2.45, 0); front.rotation.y = PI / 2;
      near.position.set(-3.2, 1.3, 1.07); far.position.set(-3.2, 1.3, -1.07); far.rotation.y = PI;
      bus.add(front, near, far);
      this.junk.push(tex, mat, g, w);
      shout("honk", "BEEEP!", 1.9, "#ffe14a");
    }
    if (has("ban")) {
      const q = new Shape().cyl(0.045, 0.055, 1.9, 0, 0.95, 0, 0x6b3a1c).cyl(0.36, 0.36, 0.95, 0, 2, 0, 0xd8182a, { rz: PI / 2, seg: 24 });
      for (const x of [-0.5, 0.5]) q.cyl(0.41, 0.41, 0.12, x, 2, 0, 0xffc94a, { rz: PI / 2, seg: 24, glow: -0.5 });
      const mallet = make("hammer", q);
      const tex = words("BAN", 256, 160, (g) => { g.fillStyle = "#fff"; g.font = "900 120px 'Arial Black', Impact, sans-serif"; });
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }), g = new THREE.PlaneGeometry(0.66, 0.42);
      this.junk.push(tex, mat, g);
      for (const z of [1, -1]) { const m = new THREE.Mesh(g, mat); m.position.set(0, 2, z * 0.375); m.rotation.y = z > 0 ? 0 : PI; mallet.add(m); }
      ["BAN", "LOL", "BAN!!", "yes BAN", "W", "BAN", "do it", "BANNN", "RIP", "BAN"].forEach((text, i) => card(`chat${i}`, 256, 96, 0.8, (g) => {
        g.fillStyle = ["#7a3dff", "#ff3d8a", "#12a5b8", "#e0381e"][i % 4]; g.beginPath(); g.roundRect(6, 8, 244, 78, 30); g.fill();
        g.fillStyle = "#fff"; g.font = "900 46px system-ui, sans-serif"; g.fillText(text, 128, 49, 220);
      }));
    }
    if (has("gift")) {
      const face = 0xff4fa0, bow = 0xffe14a;
      make("box", new Shape().box(0.7, 0.05, 0.7, 0, 0.03, 0, face).box(0.05, 0.62, 0.7, -0.33, 0.33, 0, face).box(0.05, 0.62, 0.7, 0.33, 0.33, 0, face).box(0.7, 0.62, 0.05, 0, 0.33, -0.33, face).box(0.7, 0.62, 0.05, 0, 0.33, 0.33, face).box(0.13, 0.63, 0.73, 0, 0.33, 0, bow, { r: 0 }).box(0.73, 0.63, 0.13, 0, 0.33, 0, bow, { r: 0 }).box(0.6, 0.01, 0.6, 0, 0.5, 0, 0x1a0a1a, { r: 0 }));
      make("lid", new Shape().box(0.8, 0.13, 0.8, 0, 0.05, 0, face).box(0.14, 0.14, 0.81, 0, 0.055, 0, bow, { r: 0 }).box(0.81, 0.14, 0.14, 0, 0.055, 0, bow, { r: 0 }).ring(0.11, 0.035, -0.11, 0.2, 0, bow, { rz: 0.5 }).ring(0.11, 0.035, 0.11, 0.2, 0, bow, { rz: -0.5 }).ball(0.05, 0, 0.15, 0, bow));
      shout("tada", "TA-DAAA!", 1.7, "#ff8ad0");
      // What is in it.
      this.friend = buildRig(castOf("hafsa"), { fine: true });
      this.friend.root.visible = false;
      this.junk.push(this.friend);
      this.group.add(this.friend.root);
    }
    if (has("beau")) {
      this.beau = buildRig(castOf("time"), { fine: true });
      this.beau.root.visible = false;
      this.junk.push(this.beau);
      this.group.add(this.beau.root);
      for (const [i, text] of ["SMACK!", "POW!", "OLÉ!!"].entries()) shout(`beau${i}`, text, [1.2, 1.3, 2.3][i], ["#fff3c0", "#ffd23f", "#ff5a2a"][i]);
    }
    if (has("rewind")) {
      const face = new Shape().cyl(1.15, 1.15, 0.12, 0, 0, 0, 0xfff6e0, { rx: PI / 2, seg: 48 }).ring(1.17, 0.09, 0, 0, 0, 0xffc94a, { seg: 48, glow: -0.5 });
      for (let i = 0; i < 12; i += 1) { const a = (i / 12) * PI * 2; face.box(i % 3 ? 0.05 : 0.1, i % 3 ? 0.14 : 0.24, 0.03, sin(a) * 0.93, cos(a) * 0.93, 0.07, 0x1d1420, { rz: -a, r: 0 }); }
      const dial = make("clock", face);
      const spot = (n: string, w: number, h: number, z: number, c: number) => { const m = new THREE.Mesh(new Shape().box(w, h, 0.03, 0, h / 2 - 0.1, 0, c, { r: 0 }).ball(0.07, 0, 0, 0, c).done(), this.paint); m.position.z = z; m.name = n; this.junk.push(m.geometry); dial.add(m); };
      spot("short", 0.09, 0.62, 0.1, 0x1d1420); spot("long", 0.055, 0.92, 0.13, 0xd8182a);
      card("back", 320, 160, 1.15, (g) => { g.fillStyle = "#59f3ff"; g.strokeStyle = "#0a0614"; g.lineWidth = 14; g.lineJoin = "round"; for (const x of [30, 160]) { g.beginPath(); g.moveTo(x, 80); g.lineTo(x + 125, 16); g.lineTo(x + 125, 144); g.closePath(); g.stroke(); g.fill(); } });
    }
    if (has("cook")) {
      make("cauldron", new Shape().lathe([[0.001, 0.12], [0.34, 0.14], [0.52, 0.36], [0.52, 0.6], [0.42, 0.78], [0.49, 0.84], [0.46, 0.87], [0.38, 0.8], [0.44, 0.7]], 0, 0, 0, 0x24242c, { seg: 32, glow: -0.4 }).cyl(0.41, 0.41, 0.03, 0, 0.74, 0, 0x7bd92a, { seg: 30, glow: 0.7 }).cyl(0.04, 0.04, 0.2, 0.3, 0.1, 0.2, 0x24242c).cyl(0.04, 0.04, 0.2, -0.3, 0.1, 0.2, 0x24242c).cyl(0.04, 0.04, 0.2, 0, 0.1, -0.35, 0x24242c));
      // It has eyes. It should not have eyes.
      make("stew", new Shape().ball(0.23, 0, 0.02, 0, 0x7bd92a, { sy: 0.75, glow: 0.5 }).ball(0.085, -0.1, 0.17, 0.13, 0xffffff, { glow: 0.3 }).ball(0.085, 0.1, 0.17, 0.13, 0xffffff, { glow: 0.3 }).ball(0.04, -0.1, 0.18, 0.2, 0x101014).ball(0.04, 0.1, 0.18, 0.2, 0x101014));
      make("spoon", new Shape().cyl(0.016, 0.016, 0.5, 0, -0.2, 0, 0x8a5a30).ball(0.085, 0, -0.47, 0, 0x8a5a30, { sy: 0.6 }).ball(0.07, 0, -0.44, 0, 0x8ef03a, { sy: 0.7, glow: 0.8 }));
      const hat = new Shape().cyl(0.135, 0.13, 0.15, 0, 0.07, 0, 0xffffff, { seg: 24 });
      for (let i = 0; i < 6; i += 1) hat.ball(0.1, cos((i / 6) * PI * 2) * 0.1, 0.2, sin((i / 6) * PI * 2) * 0.1, 0xffffff);
      make("toque", hat.ball(0.13, 0, 0.25, 0, 0xffffff));
    }
    if (has("crack")) {
      const hole = new Shape().cyl(0.95, 0.95, 0.02, 0, 0.02, 0, 0x050208, { seg: 11 });
      for (let i = 0; i < 13; i += 1) { const a = (i / 13) * PI * 2 + (i % 2) * 0.2; hole.box(0.42, 0.2, 0.36, cos(a) * 1, 0.05, sin(a) * 1, [0x8a7a6e, 0x75665c, 0x9a8a7a][i % 3], { ry: -a, rz: 0.5 + (i % 3) * 0.12, rx: (i % 2) * 0.2, r: 0.02 }); }
      make("hole", hole);
      const split = new Shape();
      const zig = [0, 0.16, -0.13, 0.12, -0.1, 0.05];
      for (let i = 0; i < 5; i += 1) { const x0 = i / 5, z0 = zig[i], z1 = zig[i + 1], L = Math.hypot(0.2, z1 - z0) + 0.03; split.box(L, 0.012, 0.1, x0 + 0.1, 0.02, (z0 + z1) / 2, 0x050208, { ry: -Math.atan2(z1 - z0, 0.2), r: 0 }).box(L, 0.008, 0.16, x0 + 0.1, 0.012, (z0 + z1) / 2, 0xff7a1e, { ry: -Math.atan2(z1 - z0, 0.2), r: 0, glow: 1.4 }); }
      make("split", split);
      for (const [i, text] of ["crick", "CRACK", "KRRAKK!!"].entries()) shout(`crack${i}`, text, [1.1, 1.4, 2.4][i], ["#fff3c0", "#ffd23f", "#ff5a2a"][i]);
    }
    if (has("pins")) {
      const pin = new Shape().cyl(0.008, 0.003, 0.34, 0, -0.17, 0, 0xe6ecf4, { glow: -0.5 });
      const tips = [0xff4fa0, 0x2ce0d8, 0xffd23f, 0xb070ff].map((c) => new THREE.Mesh(new Shape().ball(0.042, 0, 0.02, 0, c, { glow: 0.5 }).done(), this.paint));
      const shaft = pin.done();
      this.junk.push(shaft, ...tips.map((m) => m.geometry));
      for (let i = 0; i < 24; i += 1) {
        const m = new THREE.Group();
        m.add(new THREE.Mesh(shaft, this.paint), tips[i % 4].clone());
        m.visible = false;
        this.things[`pin${i}`] = m;
        this.group.add(m);
      }
      // As tall as a person, and it closes.
      make("safety", new Shape().cap(0.045, 1.5, -0.2, 0, 0, 0xdfe6f0, { glow: -0.7 }).cap(0.035, 1.5, 0.2, 0, 0, 0xdfe6f0, { glow: -0.7 }).ring(0.2, 0.045, 0, -0.78, 0, 0xdfe6f0, { rz: PI, arc: PI, glow: -0.7 }).ball(0.29, 0, 0.82, 0, 0xffc94a, { sy: 0.75, sz: 0.45, glow: -0.4 }));
    }
    if (has("basim")) {
      // Five plates, each with a different dinner still on it, and the pan they came out of.
      const rests = [[0x9a5a1c, 0xc77a22], [0x7a2a12, 0xd8481e], [0x5a6a1e, 0x8a9a2e], [0x6a4020, 0xe0b040], [0x4a3018, 0x7fae5a]];
      rests.forEach(([a, b], i) => {
        const q = new Shape().lathe([[0.001, -0.02], [0.13, -0.02], [0.17, -0.01], [0.22, 0.022], [0.213, 0.03], [0.165, 0.002], [0.001, -0.006]], 0, 0, 0, [0xf4eee0, 0xdfe8ee, 0xf0dcc4, 0xe8efe0, 0xf4e4ea][i], { seg: 32 });
        q.ball(0.09, 0.02, 0, 0.02, a, { sy: 0.16, sx: 1.25 }).ball(0.05, -0.07, 0, -0.06, b, { sy: 0.2 }).ball(0.03, 0.1, 0.002, -0.05, b, { sy: 0.3 });
        for (let n = 0; n < 7; n += 1) q.cap(0.006, 0.022, cos(n * 2.4 + i) * 0.11, 0.008, sin(n * 2.4 + i) * 0.11, 0xfff6dc, { rz: 1.5, ry: n });
        // Things have started to grow.
        q.ball(0.02, -0.02, 0.012, 0.09, 0x7fae5a, { sy: 0.5 }).ball(0.014, 0.0, 0.012, 0.11, 0x9ac46a, { sy: 0.5 });
        make(`dish${i}`, q);
      });
      make("pan", new Shape().lathe([[0.001, -0.04], [0.25, -0.04], [0.31, 0.05], [0.295, 0.055], [0.24, -0.02], [0.001, -0.02]], 0, 0, 0, 0x26262c, { seg: 32, glow: -0.4 }).cap(0.026, 0.36, 0.5, 0.05, 0, 0x5a2c14, { rz: PI / 2 }).ball(0.17, 0, -0.01, 0, 0x7a4a14, { sy: 0.16 }).ball(0.07, 0.08, 0.005, 0.07, 0xd8902a, { sy: 0.35 }).ball(0.05, -0.1, 0.004, 0.02, 0x9ac46a, { sy: 0.4 }));
      // A good deal longer than a real one, so that it can be seen from the back row.
      make("cig", new Shape().cyl(0.009, 0.009, 0.13, 0, 0, 0, 0xfaf6ee).cyl(0.0095, 0.0095, 0.05, 0, -0.088, 0, 0xd8903a).ball(0.011, 0, 0.068, 0, 0xff5a1a, { glow: 2.6 }));
      make("lighter", new Shape().box(0.045, 0.08, 0.022, 0, 0, 0, 0xe0281a, { r: 0.006 }).box(0.042, 0.018, 0.02, 0, 0.048, 0, 0xd8dce4, { r: 0, glow: -0.6 }).ball(0.016, 0, 0.085, 0, 0xffb52e, { sy: 2, glow: 2.6 }));
    }
  }

  private first(key: string, when: boolean) {
    if (!when || this.once.has(key)) return false;
    this.once.add(key);
    return true;
  }
  private show(n: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) {
    const m = this.things[n];
    if (!m) return;
    m.visible = true; m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.setScalar(s);
  }

  hide() {
    if (!this.was) return;
    this.was = null;
    this.once.clear();
    this.slideN = -1;
    this.wrists.clear();
    for (const [k, m] of Object.entries(this.things)) if (k !== "hour" && k !== "minute") m.visible = false;
    for (const m of [...this.guns, ...this.tracers, ...this.beams]) m.visible = false;
    for (const r of this.boys) r.root.visible = false;
    for (const m of [...this.flames, ...this.slashes, ...this.rain]) m.visible = false;
    for (const p of this.plates) { p.plate.visible = false; for (const f of p.fire) f.visible = false; }
    if (this.lulu) this.lulu.root.visible = false;
    if (this.pair) this.pair.twin.root.visible = this.pair.both.root.visible = false;
    if (this.friend) this.friend.root.visible = false;
    if (this.beau) this.beau.root.visible = false;
    if (this.scarf) this.scarf.visible = false;
    this.late = null;
  }

  /** After everybody has moved: what they are holding goes where their hands went. */
  hold() {
    this.late?.();
  }

  /** Where the words go when it is not the fighter himself who says them. */
  head(double: boolean, out: THREE.Vector3): THREE.Vector3 | null {
    const p = this.pair;
    const r = p?.both.root.visible ? p.both : double && p?.twin.root.visible ? p.twin : double && this.friend?.root.visible ? this.friend : double && this.beau?.root.visible ? this.beau : null;
    return r ? this.mouth(r, out) : null;
  }

  /* --- hands that hold things ------------------------------------------------------------- */

  /** Ahead of somebody, and to their right, along the ground. */
  private ahead(face: number) {
    return new THREE.Vector3(face * cos(0.42), 0, sin(0.42));
  }
  private palm(r: Rig, h: Hand, out = new THREE.Vector3(), along = 0) {
    if (!r.bones) return out.copy(r.root.position).setY(1.4);
    const [x, y, z] = (r.bones.handL.userData.palm as number[] | undefined) ?? [0, -0.1, 0.018];
    r.bones[h].updateWorldMatrix(true, false);
    return r.bones[h].localToWorld(out.set(h === "handL" ? x : -x, y - along, z));
  }
  /** From the middle of the plate to where this hand has it. */
  private rim(face: number, h: Hand) {
    const f = this.ahead(face);
    const k = (h === "handL" ? -1 : 1) * cos(GRIP);
    return new THREE.Vector3(-f.z * k - f.x * sin(GRIP), 0, f.x * k - f.z * sin(GRIP)).multiplyScalar(PLATE - 0.02);
  }
  /** Bring a palm to a place: the wrist goes wherever that needs it to be. */
  private bring(r: Rig, h: Hand, to: THREE.Vector3, w = 1) {
    if (!r.bones) return { part: h, to: to.clone(), w };
    // How the hand sits on the wrist changes with where the arm goes, and the arm goes by how the
    // hand sat a moment ago. Taken at its word every frame, the two of them never stop shaking.
    const off = r.bones[h].getWorldPosition(new THREE.Vector3()).sub(this.palm(r, h));
    const key = `${r.root.id}${h}`;
    const was = this.wrists.get(key);
    if (was) was.lerp(off, 1 - Math.exp(-this.dt * 9)); else this.wrists.set(key, off);
    return { part: h, to: to.clone().add(this.wrists.get(key)!), w };
  }
  /** Where the plate must be, going by the hands that are on it. */
  private held(r: Rig, face: number, hands: Hand[]) {
    const c = new THREE.Vector3();
    for (const h of hands) c.add(this.palm(r, h).sub(this.rim(face, h)));
    return c.divideScalar(hands.length);
  }
  private mouth(r: Rig, out = new THREE.Vector3()) {
    if (!r.bones) return out.copy(r.root.position).setY(2);
    const [, y, z] = (r.bones.head.userData.eye as number[] | undefined) ?? [0, 0.03, 0.08];
    r.bones.head.updateWorldMatrix(true, false);
    return r.bones.head.localToWorld(out.set(0, y - 0.075, z + 0.03));
  }

  /** Set light to somebody. `k`: how high it has got, for each part of them. */
  private burn(list: THREE.Sprite[], who: Rig, time: number, d: number, k: (n: number) => number, bend: number) {
    list.forEach((f, i) => {
      const n = i % PARTS.length;
      const b = who.bones?.[PARTS[n]];
      const h = k(n);
      // Each one licks up, thins out and starts again from the bottom.
      const life = (time * (1.5 + (i % 5) * 0.17) + i * 0.37) % 1;
      f.visible = Boolean(b) && h > 0.02;
      if (!b || !f.visible) return;
      b.getWorldPosition(f.position);
      const a = i * 2.4 + Math.floor(time * 1.5 + i * 0.37) * 1.9;
      f.position.x += cos(a) * 0.13; f.position.z += 0.1 + sin(a) * 0.12;
      f.position.y += (n === 0 ? 0.14 : -0.12) + life * 0.32;
      const wide = h * (n === 0 ? 0.62 : n < 6 ? 0.6 : 0.46);
      f.scale.set(wide * (i % 2 ? -1 : 1), h * (0.75 + life * 0.75), 1);
      f.material.opacity = sin(min(1, life * 1.15 + 0.1) * PI) ** 0.7;
      f.material.rotation = sin(time * 9 + i * 1.7) * 0.2 - bend;
    });
  }
  /** One more plate, and one more fire. */
  private setting(i: number) {
    let p = this.plates[i];
    if (p) return p;
    const plate = this.things.plate.clone(), rice = plate.children[0], fire: THREE.Sprite[] = [];
    for (let n = 0; n < 13; n += 1) {
      const mat = this.flames[0].material.clone();
      const f = new THREE.Sprite(mat);
      f.center.set(0.5, 0.15); f.visible = false;
      this.junk.push(mat);
      fire.push(f);
      this.group.add(f);
    }
    this.group.add(plate);
    p = this.plates[i] = { plate, rice, fire };
    return p;
  }

  /** Where each of them was when it left his hand. */
  private tossed: THREE.Vector3[] = [];
  private wrists = new Map<string, THREE.Vector3>();
  private dt = 0;
  /** One frame of whichever scene is on. */
  play(s: Special, me: Rig, you: Rig, time: number, dt: number, guests: Guest[] = []): { by: Act; to: Act; guests?: Act[] } {
    this.dt = dt;
    if (this.was !== s) { this.hide(); this.was = s; }
    const d = s.by.face;
    const { t } = s;
    const X = s.at;
    const bx = X - d * 1.3;
    const vx = X + d * 1.3;
    const fx = this.fx;
    const hit = (at: number, for_ = 0.16) => t > at && t < at + for_;
    const fall = (at: number): Act => ({ pose: t < at + 0.25 ? { pitch: 0.8, aL: 1.6, aR: 1.5, oL: 0.8, oR: 0.8, lL: 0.8, lR: 0.9, kL: -0.5, kR: -0.7 } : LYING, x: d * min(1.1, (t - at) * 3), y: max(0, sin(min(1, (t - at) / 0.4) * PI)) * 0.7, snap: 16, mood: "out" });
    const hand = (r: Rig, side: "handL" | "handR", v: THREE.Vector3) => (r.bones ? r.bones[side].getWorldPosition(v) : v.set(r.root.position.x, 2, 0));

    switch (s.id) {
      case "jakho": {
        // One pose after another, and every one of them lands.
        const up = step(1.3, 2, t) * (1 - step(4.35, 4.55, t));
        if (Math.random() < dt * 40 && t > 0.9) fx.puff(vx + (Math.random() - 0.5) * 1.4, up * 1.2 + Math.random() * 2, 0.4, [0x9a3dff, 0xc77dff, 0x5a1aff][Math.floor(Math.random() * 3)], 0.8, 0.8, [0, 1.6, 0], 1);
        const poses: [number, Q][] = [
          // A hand through the hair.
          [0, { aR: 2.5, eR: 2.1, oR: 0.35, aL: -0.35, oL: 0.75, eL: 1.05, hL: -0.6, roll: -0.12, tilt: 0.18, nod: -0.1, spin: 0.35 }],
          // Both guns.
          [1.15, { oL: 1.5, oR: 1.5, hL: 1.95, hR: 1.95, eL: 0, eR: 0, bow: -0.14, nod: -0.1, look: 0.4, split: 0.2, spin: 0.6 }],
          // The Bravo: one up, one down, all of him to the side.
          [1.9, { oR: 1.75, hR: 1.85, eR: 0, aL: 0.35, oL: 0.95, hL: -1.55, eL: 0.35, roll: 0.24, twist: -0.4, lL: 0.45, kL: -0.55, lR: -0.2, split: 0.16, tilt: -0.15, spin: 0.5 }],
          [2.55, { oL: 1.75, hL: 1.85, eL: 0, aR: 0.35, oR: 0.95, hR: -1.55, eR: 0.35, roll: -0.24, twist: 0.4, lR: 0.45, kR: -0.55, lL: -0.2, split: 0.16, tilt: 0.15, spin: 0.7 }],
          // The one from the front of the magazine.
          [3.2, { aL: 0.8, aR: 0.8, oL: 0.55, oR: 0.55, hL: -1.35, hR: -1.35, eL: 0.55, eR: 0.55, bow: 0.34, nod: -0.25, split: 0.2, kL: -0.3, kR: -0.3, lL: 0.2, lR: 0.2, spin: 0.5 }],
          // Catalogue, page four: hand behind the head, hip out.
          [3.8, { aR: 2.45, eR: 2.3, oR: 0.75, aL: -0.35, oL: 0.75, eL: 1.05, hL: -0.6, roll: 0.22, twist: -0.25, lL: 0.3, kL: -0.35, tilt: 0.24, nod: -0.12, spin: 0.55 }],
          [4.35, { aL: 0.4, aR: 0.6, eR: 0.1, bow: 0.4, lL: 0.4, kL: -0.5, lR: -0.4 }],
          [4.95, { ...FOLD, nod: -0.12, spin: 0.5 }],
        ];
        const now = poses.filter(([h]) => t >= h).pop()![1];
        poses.slice(1, 6).forEach(([h], i) => { if (this.first(`p${i}`, t > h + 0.08)) { fx.ring(bx, 1.5, 0.2, 0x9a4dff, 7); fx.shake(0.3); fx.star(bx + d * 0.75, 2.3, 0.3, d * 0.6, 1.6, 1); fx.star(bx - d * 0.75, 1.9, 0.3, -d * 0.6, 1.2, 0.8); } });
        if (this.first("slam", t > 4.5)) { fx.ring(vx, 0.15, 0, 0xc77dff, 9); fx.shake(0.9); fx.spark(vx, 0.4, 0, 0xb070ff, 40, 8); }
        return {
          by: { pose: now, y: 0.3 * step(0.9, 1.3, t) * (1 - step(4.2, 4.5, t)), snap: 34, mood: t > 4.3 && t < 4.95 ? "fierce" : "smug" },
          to: t > 4.5 ? { ...fall(4.5), x: 0 } : { pose: up > 0.05 ? { bow: -0.25, nod: -0.4, aL: 0.5, aR: 0.4, oL: 1.1, oR: 1.1, eL: 0.4 + abs(sin(t * 21)) * 0.3, eR: 0.5, lL: 0.3 + sin(t * 9) * 0.2, lR: 0.1 - sin(t * 9) * 0.2, kL: -0.7, kR: -0.8, fL: -0.6, fR: -0.6, roll: sin(t * 17) * 0.1 } : SCARED, y: up * (1.25 + sin(t * 5) * 0.08), mood: "scared", snap: 20 },
        };
      }
      case "mujahid": {
        // Turns round, bends over, and lets the beans do the talking.
        const toots = [1.7, 2.3, 2.9];
        const back = step(0.75, 1.15, t) * (1 - step(4.35, 4.7, t));
        const now = toots.some((h) => t > h && t < h + 0.45);
        const big = t > 3.75 && t < 4.3;
        const strain = t > 3.15 && t < 3.75;
        const tall = me.look.tall * SCALE;
        // Where it comes out, pointed straight at the other one.
        const ox = bx + d * 0.5, oy = tall * 0.5;
        const blow = (n: number, power: number) => {
          for (let i = 0; i < n; i += 1) {
            const v = power * (0.5 + Math.random() * 0.7);
            fx.puff(ox, oy + (Math.random() - 0.5) * 0.12, 0.15 + (Math.random() - 0.5) * 0.15, [0x5cc22e, 0x86cc2c, 0x4a9a20, 0x9adf3a][Math.floor(Math.random() * 4)], 0.16 + Math.random() * 0.1, 1.1 + Math.random() * 0.5, [d * v, 0.25 + Math.random() * 0.7, (Math.random() - 0.5) * 0.9], 2.4);
          }
        };
        if (now && Math.random() < dt * 60) blow(2, 3.4);
        if (big) blow(Math.max(1, Math.round(dt * 170)), 6.5);
        // It hangs around.
        if (t > 1.9 && t < 5 && Math.random() < dt * 14) fx.puff(vx + (Math.random() - 0.5) * 1.3, 0.7 + Math.random() * 1.3, 0.3, 0x6fbf2f, 0.4, 1.1, [0, 0.35, 0], 1.6);
        toots.forEach((h, i) => { if (this.first(`toot${i}`, t > h)) { fx.shake(0.25 + i * 0.12); fx.ring(ox, oy, 0.1, 0x9dff3a, 1.6 + i * 0.5); } });
        if (this.first("boot", t > 3.78)) { fx.shake(1); fx.ring(ox, oy, 0.1, 0x9dff3a, 7); fx.spark(vx, 1.4, 0.3, 0x9dff3a, 34, 8); }
        const push = now ? sin(t * 60) * 0.05 : strain ? sin(t * 50) * 0.03 : 0;
        const bent: Q = { spin: PI * back, bow: 1.15 + push + (big ? 0.12 : 0), nod: -0.35, look: 0.5, tilt: 0.15, lL: 0.95, kL: -1.0, lR: 0.95, kR: -1.0, split: 0.16, aL: 1.25, aR: 1.25, oL: 0.12, oR: 0.12, eL: 0.35, eR: 0.35, hL: 0.1, hR: 0.1 };
        const sniff: Q = { tilt: 0.25, nod: -0.15, bow: 0.12, aR: 0.3 };
        // Nose pinched, the other hand waving it away.
        const pinch: Q = { bow: 0.2 + sin(t * 8) * 0.08, nod: 0.1, tilt: -0.2, aR: 1.75, eR: 2.25, hR: -0.35, oR: 0, aL: 1.3 + sin(t * 17) * 0.25, eL: 1.3 + cos(t * 17) * 0.45, oL: 0.3, twist: 0.25 };
        const gag: Q = { bow: 0.8 + sin(t * 9) * 0.1, nod: 0.35, aR: 1.7, eR: 2.3, hR: -0.4, aL: 0.9, eL: 1.7, hL: -0.8, lL: 0.4, kL: -0.9, lR: -0.2, kR: -0.8, roll: sin(t * 4) * 0.14 };
        return {
          // A proper squat, from the recordings: this is not a move to do with stiff legs.
          by: { real: t > 0.75 && t < 4.4 ? { clip: "g_side", u: 0.5 + sin(t * 2) * 0.2 + push, parts: { trunk: 0, head: 0, armL: 0, armR: 0 } } : undefined, pose: t < 0.75 ? { aL: 0.7, aR: 0.7, eL: 1.7, eR: 1.7, hL: -0.9, hR: -0.9, bow: 0.25, nod: 0.15, tilt: 0.15 } : t < 4.4 ? bent : { spin: 0, aR: 1.7, eR: 1.9, hR: 0.2, aL: 0.1, tilt: 0.12, nod: -0.05 }, mood: strain ? "fierce" : t > 1.6 ? "smug" : "calm", snap: 16 },
          to: t > 3.95 ? { ...fall(3.95), x: d * min(2, (t - 3.95) * 5) } : { pose: t < 1.8 ? sniff : t < 2.9 ? pinch : gag, x: d * (t > 1.7 ? min(0.5, (t - 1.7) * 0.35) : 0), mood: t < 1.75 ? "calm" : t < 2.2 ? "shocked" : "disgusted", snap: 18 },
        };
      }
      case "lilichka": {
        const times = [1.7, 2.05, 2.4, 2.75];
        times.forEach((h, i) => {
          const k = (t - (h - 0.38)) / 0.38;
          const n = `s${i}`;
          if (this.things[n]) this.things[n].visible = k > 0 && k < 1;
          if (k > 0 && k < 1) { this.show(n, lerp(bx + d * 0.5, vx, k), lerp(1.9, 1.7 - i * 0.15, k) + sin(k * PI) * 0.25, 0.25, 0, t * 6, t * 14, 0.24); if (Math.random() < 0.7) fx.star(lerp(bx, vx, k), 1.8, 0.3, (Math.random() - 0.5) * 2, 1, 0.5); }
          if (this.first(n, k >= 1)) { for (let q = 0; q < 12; q += 1) fx.star(vx, 1.6, 0.3, (Math.random() - 0.5) * 7, 2 + Math.random() * 4); fx.shake(0.2); }
        });
        const k = step(3.05, 3.7, t);
        if (t > 2.95 && t < 4.6) this.show("star", vx, t < 3.7 ? lerp(8, 2.6, k * k) : 0.9 + 0 * t, 0.2, 0, t < 3.7 ? t * 4 : 0.3, t < 3.7 ? t * 3 : 0.2, 1.15);
        else if (this.things.star) this.things.star.visible = false;
        if (this.first("big", t > 3.7)) { fx.shake(1); fx.ring(vx, 0.15, 0, 0xffd45a, 9); for (let q = 0; q < 46; q += 1) fx.star(vx, 1.4, 0.3, (Math.random() - 0.5) * 12, 2 + Math.random() * 8, 1.4); }
        const n = times.findIndex((h) => t < h + 0.05);
        const l = n % 2 === 0;
        const throwing = t > 1.25 && t < 2.85;
        return {
          by: { pose: t < 0.95 ? { spin: 2 * PI * step(0, 0.42, t), aL: 2.6, aR: 2.6, oL: 0.35, oR: 0.35, eL: 0.4, eR: 0.4 } : throwing ? { spin: 2 * PI, ...(l ? { aL: 1.6, eL: 0.1, aR: 2.4, eR: 1.6, twist: -0.5 } : { aR: 1.6, eR: 0.1, aL: 2.4, eL: 1.6, twist: 0.5 }), lL: 0.4, lR: -0.3, kL: -0.2 } : t < 3.7 ? { spin: 2 * PI, aL: 2.9, aR: 2.9, oL: 0.2, oR: 0.2, nod: -0.4, bow: -0.15 } : { spin: 2 * PI, aR: -0.35, oR: 0.75, eR: 1.05, roll: -0.12, tilt: 0.14, aL: 2.2, eL: 2, nod: -0.05 }, mood: t > 3.7 ? "happy" : "proud", snap: 24 },
          to: t > 3.7 ? { ...fall(3.7), x: 0, y: 0 } : { pose: times.some((h) => hit(h, 0.22)) ? HURT : t < 1.2 ? { aL: 1.9, eL: 1.7, hL: -0.2, nod: 0.1, bow: 0.05 } : SCARED, mood: t < 1 ? "high" : undefined, snap: 26 },
        };
      }
      case "dread": {
        // Nobody is touched. It would have been kinder.
        const tall = you.look.tall * SCALE;
        const knees = step(8.3, 8.8, t);
        const sad = step(2.6, 4.6, t);
        const wail = t > 10.1 && t < 11.7;
        const near = 0.75 * step(4.6, 5.5, t);
        const top = this.mouth(you).add(new THREE.Vector3(0, 0.09, 0.03));
        // Weather, for one.
        const cloud = step(4.4, 5.2, t) * (1 - step(11.6, 12, t));
        const cy = top.y + 0.95;
        if (cloud > 0.02) this.show("cloud", vx + sin(t * 0.9) * 0.08, cy + 0.5 * (1 - cloud), 0, 0, 0, 0, cloud); else this.things.cloud.visible = false;
        this.rain.forEach((m, i) => {
          m.visible = cloud > 0.9;
          const k = (t * 1.7 + i * 0.317) % 1;
          m.position.set(vx + sin(i * 12.9) * 0.62, lerp(cy - 0.1, 0.05, k), cos(i * 7.7) * 0.3);
        });
        // Then the taps open.
        if (t > 5.4 && t < 12 && Math.random() < dt * (wail ? 60 : 12)) fx.spark(top.x + (Math.random() - 0.5) * 0.12, top.y, top.z + 0.12, 0x58b8ff, 1, wail ? 3.4 : 1.1, 0.5);
        for (const h of [4.5, 6.7, 8.2]) if (this.first(`q${h}`, t > h)) fx.ring(vx, tall * 0.7, 0.2, 0x5a78c8, 2.4);
        if (this.first("wail", wail)) { fx.shake(0.6); fx.ring(vx, 1.1, 0.2, 0x58b8ff, 5); }
        const eyes = (k: number) => top.clone().addScaledVector(this.ahead(-d), 0.1).add(new THREE.Vector3(0, 0, k * 0.07));
        const cry = step(6.9, 7.4, t) * (1 - step(10, 10.2, t)) + step(11.5, 11.8, t);
        const pat = step(10.6, 11, t) * (1 - step(11.5, 11.8, t));
        const sob = sin(t * 17) * 0.05;
        const shoulder = you.bones ? you.bones.armL.getWorldPosition(new THREE.Vector3()).lerp(you.bones.armR.getWorldPosition(new THREE.Vector3()), 0.5).add(new THREE.Vector3(-d * 0.1, 0.1, 0.05)) : top;
        return {
          by: {
            pose: t < 1.3 ? { aL: 1.55, eL: 0.2, hL: 0, aR: 0.2, tilt: 0.12 } : { ...FOLD, aL: 0.95, tilt: 0.22 + sin(t * 1.3) * 0.05, bow: 0.05 + knees * 0.12 + pat * 0.3, nod: 0.05 + knees * 0.25, ...(near > 0.02 && near < 0.73 ? { lL: 0.3 * sin(t * 8), lR: -0.3 * sin(t * 8), kL: -0.3, kR: -0.3 } : {}), ...(pat > 0.05 ? { aR: 1.2, eR: 0.3, hR: 0 } : {}) },
            x: d * (near + pat * 0.3), snap: 10, mood: t > 10.6 ? "smug" : t > 1.3 ? "tired" : "calm",
            reach: pat > 0.02 ? [this.bring(me, "handR", shoulder.setY(shoulder.y + abs(sin(t * 7)) * 0.07), pat)] : undefined,
          },
          to: {
            // Stopped dead, mid thought, until she starts talking.
            pose: t < 1.4 ? { aL: 1.2, eL: 1.5, aR: 0.9, eR: 1.9, lL: 0.3, lR: -0.3, kL: -0.4, kR: -0.3, twist: -0.3 }
              : wail ? { bow: -0.25 + sob, nod: -0.55, aL: 0.3, aR: 0.3, oL: 0.7, oR: 0.7, eL: 0.7, eR: 0.7, lL: 0.12, lR: 0.12, kL: -1.72, kR: -1.72, fL: -1.1, fR: -1.1, split: 0.12 }
                : { bow: sad * 0.32 + knees * 0.3 + sob * cry, nod: sad * 0.4, tilt: sad * 0.1, aL: 0.12, aR: 0.12, eL: 0.2, eR: 0.2, roll: sin(t * 1.2) * 0.04 * sad, ...(knees > 0.02 ? { lL: 0.12 * knees, lR: 0.12 * knees, kL: -1.72 * knees - 0.05, kR: -1.72 * knees - 0.05, fL: -1.1 * knees, fR: -1.1 * knees, split: 0.12 } : {}) },
            y: knees > 0.02 ? 0.06 * knees : 0, snap: 12,
            mood: t < 1.4 ? "fierce" : t < 2.8 ? "shocked" : t < 6.8 ? "sad" : "crying",
            reach: cry > 0.02 ? [this.bring(you, "handL", eyes(-1), cry), this.bring(you, "handR", eyes(1), cry)] : undefined,
          },
        };
      }
      case "lulu": {
        // She only has to call once.
        const cat = this.lulu;
        const A = this.ahead(d), B = this.ahead(-d);
        const Ar = new THREE.Vector3(-A.z, 0, A.x);
        const face = d === 1 ? 0.42 : PI - 0.42;
        const straight = d === 1 ? 0 : PI;
        const swipes = [2.9, 3.4, 3.9, 4.4];
        const on = t > 2.85 && t < 5.15;
        const home = bx + d * 0.62;
        // Dragged about by a cat.
        const reel = on ? step(2.85, 3.1, t) * (0.25 + sin((t - 2.85) * 4.6) * 0.28) : t >= 5.15 ? 0.2 : 0;
        swipes.forEach((h, i) => {
          if (this.first(`claw${i}`, t > h)) { fx.shake(0.35); fx.spark(vx + d * reel, 1.75, 0.45, 0xffffff, 9, 5); for (let q = 0; q < 5; q += 1) fx.puff(vx + d * reel + (Math.random() - 0.5) * 0.5, 1.5 + Math.random() * 0.5, 0.35, 0x15121c, 0.07, 0.9, [(Math.random() - 0.5) * 2.4, 1 + Math.random(), 0.6], 0.05); }
        });
        if (this.first("off", t > 5.2)) { fx.shake(1); fx.ring(vx, 0.15, 0, 0xffffff, 8); fx.spark(vx, 1.6, 0.4, 0xffd45a, 34, 8); }
        if (this.first("scream", t > 0.12)) { fx.shake(0.45); }
        for (const h of [0.15, 0.4, 0.65]) if (this.first(`ring${h}`, t > h)) { this.mouth(me, this.a); fx.ring(this.a.x + d * 0.2, this.a.y, this.a.z, 0xff9ad8, 2.6); }
        if (t > 1.3 && t < 2.45 && Math.random() < dt * 22) fx.puff(lerp(bx - d * 6.5, home, (t - 1.3) / 1.15), 0.1, 0.55, 0xd8c4b0, 0.12, 0.6, [-d * 1.2, 0.5, 0], 0.5);
        const mouth = this.mouth(me);
        const calling = 1 - step(1.05, 1.3, t);
        this.late = () => {
          this.slashes.forEach((m, i) => {
            const h = swipes.find((x) => t > x && t < x + 0.2);
            m.visible = h !== undefined;
            if (h === undefined) return;
            const k = (t - h) / 0.2, flip = swipes.indexOf(h) % 2 ? -1 : 1;
            this.mouth(you, m.position);
            m.position.add(this.a.set(B.x * 0.2 - flip * 0.15 + i * 0.1, -0.25 + i * 0.05, 0.5));
            m.rotation.set(0, 0, flip > 0 ? 2.6 - k * 1.4 : -1 + k * 1.4);
            m.scale.setScalar((0.75 + k * 0.45) * (1 - k * k));
          });
          if (!cat) return;
          const c = cat.root;
          c.visible = t > 1.3;
          c.scale.setScalar(0.92);
          c.rotation.set(0, straight, 0);
          const beside = home + d * 0.05;
          if (t < 2.45) {
            const k = (t - 1.3) / 1.15;
            c.position.set(lerp(bx - d * 6.5, home, k), abs(sin(t * 9)) * 0.07, 0.55);
            cat.pose(time, { ph: t * 18, run: 1, nod: 0.1 });
            return;
          }
          // Where she hangs on: claws in the collar, belly to belly.
          const chest = you.bones ? you.bones.chest.getWorldPosition(this.b) : this.b.set(vx, 1.5, 0);
          chest.addScaledVector(B, 0.27);
          chest.y -= 0.28;
          if (t < 2.85) {
            const k = (t - 2.45) / 0.4;
            c.position.set(home, 0, 0.55).lerp(chest, k);
            c.position.y += sin(k * PI) * 0.45;
            c.rotation.set(0, lerp(straight, face, k), 0.55 + k * 0.6);
            cat.pose(time, { run: 1 - k, ph: 1.2, cling: k, claw: 0, nod: 0.15, open: true });
            return;
          }
          if (t < 5.15) {
            c.position.copy(chest);
            c.position.x += sin(t * 31) * 0.015;
            c.rotation.set(0, face + sin(t * 8) * 0.12, 1.22 + sin(t * 13) * 0.07);
            cat.pose(time, { cling: 1, claw: ((t - 2.9) / 0.5) * PI + 1.2, nod: sin(t * 13) * 0.16, open: sin(t * 7) > -0.3 });
            return;
          }
          const back = (t - 5.15) / 0.5;
          if (back < 1) {
            // Off the face, over backwards, onto four feet.
            c.position.copy(chest.setX(vx)).lerp(this.a.set(X + d * 0.2, 0, 0.6), back);
            c.position.y += sin(back * PI) * 0.9;
            c.rotation.set(0, face, 1.22 + back * (2 * PI - 1.22));
            cat.pose(time, { run: sin(back * PI), ph: 4, cling: 1 - back });
            return;
          }
          const trot = min(1, (t - 5.65) / 0.75);
          const turn = step(6.3, 6.6, t);
          c.position.set(lerp(X + d * 0.2, beside, trot), 0, 0.6);
          // Home, round to face the front row, down.
          c.rotation.set(0, lerp(d === 1 ? PI : 0, -PI / 2 + d * 0.5, turn), 0);
          const sit = step(6.45, 6.8, t);
          cat.pose(time, { ph: t * 14, run: trot < 1 ? 0.6 : (1 - sit) * 0.3 * (1 - turn), sit, nod: sit * 0.05 + (hit(7, 0.4) ? 0.2 : 0), look: sin(t * 1.5) * 0.2 * sit, open: hit(7, 0.35) });
        };
        const flail = (t - 2.85) * 15;
        const point = step(1.35, 1.6, t) * (1 - step(2.9, 3.2, t));
        const hip: Q = { aR: -0.35, oR: 0.75, eR: 1.05, hR: -0.6 };
        return {
          by: {
            pose: t < 1.2 ? { aL: 1.5, aR: 1.5, eL: 1.9, eR: 1.9, oL: 0.35, oR: 0.35, bow: t < 0.25 ? -0.2 : 0.22, nod: -0.2, lL: 0.35, kL: -0.2, lR: -0.3 } : point > 0.4 ? { ...hip, aL: 1.6, eL: 0.05, oL: 0.05, twist: -0.35, lL: 0.25, lR: -0.2 } : t < 5.6 ? { ...hip, aL: 1.0, eL: 2.2, hL: 0.5, roll: sin(t * 7) * 0.04, tilt: 0.12, nod: -0.1 } : { ...hip, aL: 0.9 + sin(t * 9) * 0.1, eL: 0.5, oL: 0.05, bow: 0.22, nod: 0.3, tilt: 0.12 },
            mood: t < 1.15 ? "shocked" : point > 0.4 ? "fierce" : "happy", snap: 18,
            reach: calling > 0.02 ? ([-1, 1] as const).map((k) => this.bring(me, k < 0 ? "handL" : "handR", mouth.clone().addScaledVector(A, 0.07).addScaledVector(Ar, k * 0.1), calling * step(0, 0.12, t))) : undefined,
          },
          to: t > 5.2 ? { ...fall(5.2), x: d * min(1.3, 0.2 + (t - 5.2) * 3) } : {
            pose: on ? { bow: -0.25 + sin(flail * 0.4) * 0.15, nod: -0.3, roll: sin(flail * 0.55) * 0.22, twist: sin(flail * 0.35) * 0.4, aL: 1.7 + sin(flail) * 0.6, aR: 1.7 - sin(flail * 1.1) * 0.6, oL: 0.75, oR: 0.75, eL: 0.6, eR: 0.7, lL: 0.25 + sin(flail * 0.6) * 0.4, lR: 0.1 - sin(flail * 0.6) * 0.4, kL: -0.5, kR: -0.5 } : t < 1 ? { tilt: 0.1 } : t < 1.9 ? { look: -0.35, tilt: 0.18, aL: 0.3, eL: 1.2, oL: 0.4 } : SCARED,
            x: d * reel, mood: on ? "scared" : t < 1 ? "shocked" : t < 1.9 ? "calm" : "shocked", snap: 20,
          },
        };
      }
      case "saddy": {
        // Desk, chair, three topics. Nobody has ever made it to the third.
        const slide = t < 1.7 ? 0 : t < 3.6 ? 1 : t < 6.2 ? 2 : t < 9.5 ? 3 : 4;
        const F = this.ahead(-d);
        const S = new THREE.Vector3(-F.z, 0, F.x);
        const spot = (f: number, r: number, y: number) => new THREE.Vector3(vx + F.x * f + S.x * r, y, F.z * f + S.z * r);
        const ry = d === 1 ? 0.42 : PI - 0.42;
        const tall = you.look.tall * SCALE;
        const drop = (at: number) => 6 * (1 - step(at - 0.5, at, t));
        this.show("chair", vx - F.x * 0.12, drop(0.75), -F.z * 0.12, 0, ry);
        this.show("desk", vx + F.x * 0.74, drop(0.98), F.z * 0.74, 0, ry);
        this.show("screen", X - d * 0.2, lerp(7, 2.5, step(0.5, 1.2, t)), -2.4);
        this.draw(slide);
        if (this.first("sit", t > 0.75)) fx.shake(0.3);
        if (this.first("desk", t > 0.98)) { fx.shake(0.4); fx.ring(vx - d * 0.7, 0.1, 0.3, 0xffe0b0, 2.4); }
        const off = t > 8.95;
        ["zed", "zed2", "zed3"].forEach((n, i) => {
          const on = t > 7 && t < 8.95;
          const k = (t * 0.6 + i / 3) % 1;
          this.things[n].visible = on;
          if (on) this.show(n, vx - d * (0.35 - k * 0.75), tall * 0.72 + k * 1.1, 0.5, 0, 0, sin(t * 2 + i) * 0.3, (0.5 + k * 0.75) * min(1, (1 - k) * 5));
        });
        if (this.first("thud", t > 9)) { fx.shake(1.1); fx.ring(vx, 0.12, 0.9, 0xffe0b0, 6); fx.spark(vx, 0.4, 0.9, 0xfff3d8, 26, 6); for (let q = 0; q < 10; q += 1) fx.puff(vx + (Math.random() - 0.5) * 1.6, 0.15, 0.9, 0xd8c4b0, 0.3, 0.8, [(Math.random() - 0.5) * 3, 0.5, 0.6], 0.8); }
        const bored = step(4.7, 5.2, t) * (1 - step(6.3, 6.9, t));
        const gone = step(6.4, 7.2, t);
        const slip = step(8.5, 8.95, t);
        const sigh = sin(t * 1.7) * 0.03;
        const top = 1.05;
        const sit = t > 0.7;
        const desk = step(1.1, 1.5, t) * (1 - slip);
        const cheek = this.mouth(you).add(new THREE.Vector3(S.x * 0.09, -0.13, S.z * 0.09));
        const right = spot(0.62, 0.2 - gone * 0.12, top + 0.02).lerp(cheek, bored);
        this.late = () => {
          // Held against the chest, by the hand that is not waving about.
          const at = this.palm(me, "handR");
          this.show("book", at.x, at.y, at.z, 0.25, d * 0.6, PI / 2 - 0.2, 0.85);
        };
        return {
          by: { real: t > 1 && t < 9.4 ? { clip: "teach", u: sway("teach", t, 1.3), parts: { armR: 0 } } : undefined, pose: t < 0.95 ? { aR: 1.4, eR: 0.7, aL: 1.5, eL: 0.2, bow: 0.12 } : { aR: 0.55, eR: 1.75, hR: -0.45, aL: 1.35 + sin(t * 3) * 0.25, eL: 0.9 + sin(t * 4.3) * 0.4, oL: 0.2, twist: sin(t * 0.9) * 0.3, look: sin(t * 0.9) * 0.4, nod: sin(t * 2) * 0.08, lL: sin(t * 1.3) * 0.12 }, x: d * (sin(t * 0.8) * 0.18 - 0.25), mood: t > 9.4 ? "smug" : t > 8.95 ? "shocked" : "proud", snap: 12 },
          to: off ? { pose: t < 9.35 ? { ...LYING } : LYING, x: d * 0.1, z: 0.5 + 0.4 * step(8.95, 9.1, t), snap: 13, mood: "out" } : !sit ? { pose: SCARED, mood: "shocked" } : {
            pose: { lL: 1.5, lR: 1.45, kL: -1.5, kR: -1.45, split: 0.09, aL: 0.75, aR: 0.75, eL: 0.9, eR: 0.9, bow: 0.06 + bored * 0.3 + gone * 0.92 + sigh, nod: bored * 0.12 + gone * 0.5, tilt: bored * 0.32 + gone * 0.35, look: bored * 0.25, lean: d * slip * 0.95 },
            y: 0.06, z: slip * 0.5, snap: slip > 0 ? 24 : 9,
            mood: t < 1.5 ? "shocked" : t < 3 ? "calm" : t < 4.7 ? "tired" : t < 6.8 ? "sleepy" : "asleep",
            reach: desk > 0.02 ? [this.bring(you, "handR", right, desk), this.bring(you, "handL", spot(0.62, -0.2 + gone * 0.12, top + 0.02), desk)] : undefined,
          },
        };
      }
      case "biryani": {
        // Out of the pot, onto the plate, from one pair of hands to the other. Then the chilli arrives.
        const A = this.ahead(d), B = this.ahead(-d);
        const Ar = new THREE.Vector3(-A.z, 0, A.x);
        const mine = me.look.tall * SCALE, theirs = you.look.tall * SCALE;
        const walk = 0.95 * step(2.7, 3.45, t) * (1 - step(4.25, 4.9, t));
        const mx = bx + d * walk;
        const lit = t > 5.75;
        const down = t > 8.1;
        const flee = lit && !down ? 0.3 * step(5.75, 6.2, t) + sin((t - 5.75) * 5) * 0.3 * step(6, 6.4, t) : 0;
        const V = vx + d * flee;
        const at = (x: number, f: THREE.Vector3, far: number, y: number) => new THREE.Vector3(x + f.x * far, y, f.z * far);
        // The pot, to the right of the cook.
        const pot = at(bx, A, 0.66, 0.84).addScaledVector(Ar, 0.2);
        const cook = step(0.55, 0.85, t) * (1 - step(2.45, 2.7, t));
        if (cook > 0.01) this.show("pot", pot.x, pot.y - (1 - cook) * 0.2, pot.z, 0, 0, 0, cook); else this.things.pot.visible = false;
        if (cook > 0.9 && Math.random() < dt * 9) fx.puff(pot.x + (Math.random() - 0.5) * 0.3, pot.y + 0.2, pot.z, 0xffe9d6, 0.06, 0.8, [d * 0.3, 0.8, 0], 0.22);
        if (this.first("away", t > 2.5)) for (let q = 0; q < 8; q += 1) fx.puff(pot.x + (Math.random() - 0.5) * 0.6, pot.y - 0.2 + Math.random() * 0.4, pot.z, 0xffe6cc, 0.25, 0.6, [0, 0.8, 0], 0.8);

        // Where the plate is wanted. Where it is depends on the hands.
        const meet = new THREE.Vector3(X + d * 0.47, min(mine, theirs) * 0.6, 0.27);
        const want = at(mx, A, 0.46, mine * 0.585).addScaledVector(A, 0.1 * (1 - step(2.5, 2.8, t))).addScaledVector(Ar, -0.05 * (1 - step(2.5, 2.8, t))).lerp(meet, step(2.95, 3.5, t));
        const taken = at(V, B, 0.44, theirs * 0.6).lerp(meet, 1 - step(3.95, 4.35, t));
        const swap = step(3.72, 3.92, t);
        const letGo = 1 - step(3.95, 4.1, t);
        const grab = step(3.3, 3.7, t);

        // Two and a half scoops: down into the pot, over to the plate.
        const scoop = 0.5 - 0.5 * cos(((t - 1) / 0.6) * 2 * PI);
        const ladling = step(0.7, 0.95, t) * (1 - step(2.35, 2.5, t));
        const spoonAt = pot.clone().setY(pot.y + 0.36).lerp(want.clone().setY(want.y + 0.3), scoop);
        spoonAt.y += sin(scoop * PI) * 0.1;
        const served = step(1.2, 2.4, t);

        // Fingers, like everybody's mother taught them.
        const bites = [4.45, 5.0];
        const u = bites.map((b) => (t - b) / 0.55).find((k) => k > 0 && k < 1) ?? -1;
        const lift = u < 0 ? 0 : step(0.15, 0.5, u) * (1 - step(0.8, 1, u));
        const eating = step(4.3, 4.45, t) * (1 - step(5.5, 5.65, t));
        const mouth = this.mouth(you);
        const fingers = taken.clone().setY(taken.y + 0.15).lerp(mouth.clone().addScaledVector(B, 0.1).setY(mouth.y - 0.03), lift);
        const left = 1 - 0.62 * step(4.5, 5.5, t);

        if (lit && !down) {
          if (t < 6.6 && Math.random() < dt * 80) fx.puff(mouth.x + B.x * 0.15, mouth.y, mouth.z + 0.1, [0xff5a1f, 0xffc12e, 0xff2a10][Math.floor(Math.random() * 3)], 0.14, 0.45, [B.x * 5, 0.6 + Math.random(), B.z * 2], 1.3);
          if (Math.random() < dt * 45) fx.puff(V + (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * theirs * 0.8, 0.15, [0xff5a1f, 0xff8a1f, 0x5a4a4a][Math.floor(Math.random() * 3)], 0.26, 0.6, [0, 2.4, 0], 0.2);
        }
        if (down && Math.random() < dt * 14) fx.puff(V + (Math.random() - 0.5) * 1.2, 0.4, 0.2, 0x4a4248, 0.22, 1.1, [0, 1.3, 0], 0.5);
        if (this.first("spicy", t > 5.75)) { fx.shake(0.8); fx.ring(vx, theirs * 0.8, 0.2, 0xff5a1f, 5); }
        if (this.first("whoof", t > 6.1)) { fx.shake(0.7); fx.spark(vx, 1.3, 0.3, 0xffa32e, 34, 7); }
        if (this.first("last", t > 8.1)) { fx.shake(1.1); fx.ring(V, 0.15, 0, 0xff7a1e, 9); fx.spark(V, 1, 0.3, 0xffc12e, 44, 9); }

        const run = (t - 5.75) * 15;
        const carry: Q = { aL: 0.75, eL: 1.2, aR: 0.75, eR: 1.2, oL: 0.12, oR: 0.12 };
        const ablaze = (r: number): Q => ({ lL: sin(r) * 0.75 + 0.35, lR: -sin(r) * 0.75 + 0.35, kL: -0.7 - max(0, -sin(r)) * 0.9, kR: -0.7 - max(0, sin(r)) * 0.9, aL: 0.9, eL: 1.1, aR: 2.5 + sin(r * 1.1) * 0.45, oR: 0.45, eR: 0.5, bow: -0.12, nod: -0.35, tilt: sin(r * 0.5) * 0.25, twist: sin(r) * 0.25, lift: abs(sin(r)) * 0.12 });
        const takeL = this.rim(-d, "handL"), takeR = this.rim(-d, "handR");
        // Nobody goes without. Theirs come through the air, one after another, and what is on them is the same.
        const serve: (() => void)[] = [];
        const others = guests.map((g, i): Act => {
          const set = this.setting(i), high = g.rig.look.tall * SCALE, late = i * 0.07;
          const thrown = 2.75 + i * 0.13, caught = thrown + 0.65;
          const amok = lit && !down ? 0.3 * step(5.75 + late, 6.2 + late, t) + sin((t - 5.75) * (4.6 + (i % 3) * 0.5) + i) * 0.3 * step(6, 6.4, t) : 0;
          const lap = at(g.x + d * amok, B, 0.44, high * 0.6).setZ(B.z * 0.44 + g.z);
          const ready = step(thrown, thrown + 0.5, t);
          const chew = [4.45 + late, 5 + late].map((b) => (t - b) / 0.55).find((k) => k > 0 && k < 1) ?? -1;
          const up = chew < 0 ? 0 : step(0.15, 0.5, chew) * (1 - step(0.8, 1, chew));
          const busy = step(4.3, 4.45, t) * (1 - step(5.5, 5.65, t));
          const face = this.mouth(g.rig);
          const food = 1 - 0.62 * step(4.5 + late, 5.5 + late, t);
          if (lit && !down) {
            if (t < 6.4 && Math.random() < dt * 26) fx.puff(face.x + B.x * 0.15, face.y, face.z + 0.1, [0xff5a1f, 0xffc12e, 0xff2a10][Math.floor(Math.random() * 3)], 0.14, 0.4, [B.x * 4, 0.6 + Math.random(), B.z * 2], 1.2);
            if (Math.random() < dt * 9) fx.puff(g.x + (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * high * 0.8, g.z + 0.15, [0xff5a1f, 0xff8a1f, 0x5a4a4a][Math.floor(Math.random() * 3)], 0.26, 0.6, [0, 2.4, 0], 0.2);
          }
          if (this.first(`g${i}`, t > 6.1 + late)) fx.spark(g.x, 1.3, g.z + 0.3, 0xffa32e, 12, 6);
          if (this.first(`h${i}`, t > 8.1)) fx.spark(g.x, 1, g.z + 0.3, 0xffc12e, 14, 8);
          serve.push(() => {
            set.plate.visible = t > thrown;
            const k = min(1, (t - thrown) / (caught - thrown));
            const c = this.held(g.rig, -d, t < 4.35 ? both : ["handL"]);
            if (k < 1) { const from = at(bx, A, 0.6, mine * 0.6); from.lerp(c, k); from.y += sin(k * PI) * (0.9 + i * 0.12); c.copy(from); }
            set.plate.position.set(c.x, max(0.06, c.y), c.z);
            set.plate.rotation.set(0, k < 1 ? k * 9 : 0, k < 1 ? sin(k * PI) * 0.25 : 0);
            set.rice.visible = !down;
            set.rice.scale.set(0.55 + food * 0.45, food, 0.55 + food * 0.45);
            this.burn(set.fire, g.rig, time + i * 0.31, d, (n) => step(5.95 + late + n * 0.05, 6.35 + late + n * 0.05, t) * (down ? 0.6 * (1 - step(8.4, 9.3, t)) : 1), 0);
          });
          return down ? { ...fall(8.1), x: d * (amok + 0.3 + min(0.7, (t - 8.1) * 2)) } : {
            pose: lit ? ablaze(run * (0.94 + (i % 3) * 0.06) + i * 1.3) : t < thrown ? { tilt: t > 1 ? 0.12 : 0, nod: t > 1 && t < 2.6 ? 0.08 : 0 } : { ...carry, bow: 0.05 + up * 0.05, nod: 0.1 - up * 0.05 },
            x: d * amok, snap: 16, mood: lit ? "shocked" : t < 0.9 ? undefined : t < 1.6 ? "calm" : t < 5.35 + late ? "happy" : "shocked",
            reach: ready > 0.01 ? [
              this.bring(g.rig, "handL", lap.clone().add(takeL), ready),
              ...(lit ? [] : [this.bring(g.rig, "handR", lap.clone().add(takeR).lerp(lap.clone().setY(lap.y + 0.15).lerp(face.clone().addScaledVector(B, 0.1).setY(face.y - 0.03), up), busy), ready * (1 - step(5.6, 5.75, t)))]),
            ] : undefined,
          };
        });

        const both: Hand[] = ["handL", "handR"];
        this.late = () => {
          const from = t < 2.65 ? this.held(me, d, ["handL"]) : this.held(me, d, both).lerp(this.held(me, d, ["handL"]), 1 - step(2.65, 2.85, t));
          const to = this.held(you, -d, ["handL"]);
          if (t < 4.4) to.lerp(this.held(you, -d, both), 1 - step(4.2, 4.35, t));
          const c = from.lerp(to, swap);
          this.show("plate", c.x, max(0.06, c.y), c.z);
          this.rice.scale.set(sqrt(served) * (0.55 + left * 0.45) + 0.001, served * left + 0.001, sqrt(served) * (0.55 + left * 0.45) + 0.001);
          this.rice.visible = served > 0.02 && !down;
          const spoon = this.things.ladle;
          spoon.visible = ladling > 0.5;
          if (spoon.visible) {
            this.palm(me, "handR", spoon.position);
            const aim = pot.clone().setY(pot.y + 0.02).lerp(c.clone().setY(c.y + 0.1), scoop).sub(spoon.position).normalize();
            spoon.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), aim);
          }
          const bite = this.things.bite;
          bite.visible = u > 0.2 && u < 0.62;
          if (bite.visible) this.palm(you, "handR", bite.position, 0.075);
          serve.forEach((q) => q());
          // Head first, then all the way down.
          this.burn(this.flames, you, time, d, (n) => step(5.95 + n * 0.05, 6.35 + n * 0.05, t) * (down ? 0.6 * (1 - step(8.4, 9.3, t)) : 1), lit && !down ? cos((t - 5.75) * 5) * 0.22 * d : 0);
        };

        const step_ = abs(sin((t - 2.7) * 8)) * (walk > 0.02 && walk < 0.93 ? 1 : 0);
        const plateL = this.rim(d, "handL"), plateR = this.rim(d, "handR");
        return {
          guests: others,
          by: {
            pose: t < 4.15 ? { ...carry, bow: 0.06 + ladling * 0.2, nod: ladling * 0.15, ...(step_ ? { lL: 0.4 * sin((t - 2.7) * 8), kL: -0.35, lR: -0.4 * sin((t - 2.7) * 8), kR: -0.35 } : {}) } : t < 5.75 ? { aL: 0.5, aR: 0.5, eL: 1.9, eR: 1.9, hL: -0.7, hR: -0.7, tilt: 0.12, bow: -0.04 } : { ...FOLD, bow: -0.08, tilt: 0.1 },
            x: d * walk, snap: 16, mood: t < 5.75 ? "happy" : t < 6.8 ? "shocked" : "smug",
            reach: letGo > 0.01 ? [
              this.bring(me, "handL", want.clone().add(plateL), letGo * step(0, 0.3, t)),
              t < 2.55 ? this.bring(me, "handR", spoonAt, ladling) : this.bring(me, "handR", want.clone().add(plateR), step(2.5, 2.8, t) * letGo),
            ] : undefined,
          },
          to: down ? { ...fall(8.1), x: d * (flee + 0.3 + min(0.7, (t - 8.1) * 2)) } : {
            pose: lit ? ablaze(run) : t < 3.3 ? { tilt: t > 1 ? 0.12 : 0, nod: t > 1 && t < 2.6 ? 0.08 : 0 } : { ...carry, bow: 0.05 + lift * 0.05, nod: 0.1 - lift * 0.05 },
            x: d * flee, snap: 16,
            mood: lit ? "shocked" : t < 0.9 ? undefined : t < 1.6 ? "calm" : t < 5.35 ? "happy" : "shocked",
            reach: grab > 0.01 ? [
              this.bring(you, "handL", taken.clone().add(takeL), grab),
              ...(lit ? [] : [this.bring(you, "handR", taken.clone().add(takeR).lerp(fingers, eating), grab * (1 - step(5.6, 5.75, t)))]),
            ] : undefined,
          },
        };
      }
      case "pleeboo": {
        // Live, one hand on the camera the whole time. Until it isn't.
        const A = this.ahead(d), B = this.ahead(-d);
        const Ar = new THREE.Vector3(-A.z, 0, A.x);
        const go = 7.75, land = 8.02;
        const mouth = this.mouth(me);
        const show = step(5, 5.35, t) * (1 - step(6.7, 7, t));
        const wind = step(7.1, 7.5, t);
        const self = mouth.clone().addScaledVector(A, 0.66).addScaledVector(Ar, 0.12).setY(mouth.y + 0.02 + sin(t * 2.3) * 0.02);
        const other = mouth.clone().addScaledVector(A, 0.6).addScaledVector(Ar, 0.24).setY(mouth.y - 0.06);
        const at = self.lerp(other, show);
        const theirs = this.mouth(you);
        const cam = this.things.camera;
        this.late = () => {
          cam.visible = true;
          cam.scale.setScalar(1.15);
          if (t < go) {
            this.palm(me, "handR", cam.position);
            // Pointed at himself, then at them, then at himself again.
            const to = this.mouth(me, this.b).setY(this.b.y + 0.06).lerp(this.a.copy(theirs), show);
            to.sub(cam.position).normalize();
            cam.rotation.set(-Math.asin(max(-0.6, min(0.6, to.y))), Math.atan2(to.x, to.z), wind * -0.4, "YXZ");
            this.from.copy(cam.position);
            return;
          }
          const k = (t - go) / (land - go), back = (t - land) / 0.6;
          if (k < 1) { cam.position.copy(this.from).lerp(this.a.copy(theirs).addScaledVector(B, 0.12), k); cam.position.y += sin(k * PI) * 0.12; cam.rotation.set(t * 24, 0, t * 17); }
          else if (back < 1) { cam.position.set(vx - d * (0.15 + back * 0.55), lerp(2, 0.07, back * back) + sin(back * PI) * 0.5, 0.25 + back * 0.45); cam.rotation.set(t * 12, t * 4, t * 9); }
          else { cam.position.set(vx - d * 0.7, 0.07, 0.7); cam.rotation.set(0.2, 0.7, 1.45); }
        };
        if (this.first("c1", t > land)) { fx.spark(vx, theirs.y, 0.3, 0x9fdcff, 22, 6); fx.spark(vx, theirs.y, 0.3, 0xffffff, 26, 9); fx.shake(1); fx.ring(vx, theirs.y, 0.2, 0x9fdcff, 5); }
        const chat = sin(t * 5.2);
        const L: Q = t < 1.5 ? { aL: 2.1, oL: 0.45, eL: 0.9 + sin(t * 15) * 0.3 } : show > 0.5 ? { aL: 1.5, eL: 0.1, oL: 0.15 } : t < 7 ? { aL: 0.75 + chat * 0.25, eL: 1.6 + sin(t * 3.7) * 0.45, oL: 0.35, hL: -0.2 + chat * 0.2 } : { aL: 1.3, eL: 0.4, oL: 0.2 };
        return {
          by: {
            pose: t < 7.1 ? { ...L, aR: 1.4, eR: 0.5, oR: 0.1, split: 0.16, tilt: 0.1 + chat * 0.05, nod: sin(t * 6.3) * 0.05, roll: sin(t * 2.1) * 0.04, spin: 0.3 * (1 - show), lL: 0.06, lR: 0 } : t < 7.62 ? { ...L, aR: 2.9, eR: 1.1, twist: -0.6, bow: -0.22, lL: 0.35, kL: -0.4, lR: -0.2, split: 0.16 } : t < 8.3 ? { aR: 1.15, eR: 0, twist: 0.7, bow: 0.42, lL: 0.6, kL: -0.5, lR: -0.5 } : { aL: 1.45, eL: 1.5, oL: 0.4, hL: 0.2, aR: 1.45, eR: 1.5, oR: 0.4, hR: 0.2, split: 0.18, tilt: 0.12, roll: sin(t * 5) * 0.05, spin: 0.6, lL: 0.05, lR: 0.05 },
            mood: t > 7.1 && t < 8.1 ? "fierce" : "happy", snap: t > 7.1 && t < 8.3 ? 30 : 14,
            reach: t < 7.3 ? [this.bring(me, "handR", at, step(0, 0.3, t) * (1 - step(7.05, 7.25, t)))] : undefined,
          },
          to: t > land ? { ...fall(land), x: d * min(1, (t - land) * 3) } : { pose: t < 2.6 ? { tilt: 0.18 } : t < 5 ? { aL: 0.7, aR: 0.7, oL: 0.6, oR: 0.6, eL: 1.3, eR: 1.3, hL: 0.6, hR: 0.6, tilt: -0.12, nod: -0.05 } : t < 6.8 ? { aL: 2.1, oL: 0.5, eL: 0.6 + sin(t * 13) * 0.3, tilt: -0.1 } : t < 7.5 ? { tilt: 0.15, nod: 0.05 } : SCARED, mood: t < 2.6 ? "calm" : t < 5 ? "disgusted" : t < 6.8 ? "happy" : "shocked" },
        };
      }
      case "nada": {
        const on = t > 1.15 && t < 2.35;
        const r = step(1.15, 1.6, t);
        this.beams.forEach((m, i) => {
          m.visible = on;
          if (!on) return;
          const o = (i - 3) * 0.13;
          const L = 2.1 * r;
          m.position.set(bx + d * (0.55 + L / 2), 1.62 - o + sin(t * 14 + i) * 0.03, 0.15 + cos(t * 11 + i * 1.3) * 0.1);
          m.scale.set(L, 1 + sin(t * 22 + i) * 0.25, 1);
        });
        const gay = t > 1.7 && t < 6;
        if (on || (gay && Math.random() < dt * 26)) fx.spark(vx + (Math.random() - 0.5) * 1.2, 0.6 + Math.random() * 2, 0.35, RAINBOW[Math.floor(Math.random() * 7)], on ? 2 : 1, on ? 4 : 1.5);
        if (this.first("kick", t > 6)) { fx.shake(1); RAINBOW.forEach((c) => fx.spark(vx, 1.6, 0.3, c, 9, 9)); fx.ring(vx, 0.15, 0, 0xff5ad1, 8); }
        const jabs = [4.6, 4.9, 5.2];
        const near = step(4.3, 4.55, t);
        const sass = sin(t * 5);
        return {
          by: { pose: t < 1.1 ? { aL: 0.55, aR: 0.55, eL: 2.1, eR: 2.1, oL: 0.35, oR: 0.35, bow: -0.1, lift: abs(sin(t * 8)) * 0.14 } : on ? { aL: 1.6, aR: 1.6, eL: 0.05, eR: 0.05, oL: -0.12, oR: -0.12, bow: 0.12, lL: 0.5, kL: -0.5, lR: -0.5 } : t < 4.3 ? { aL: 2.2, aR: 2.2, eL: 1.6, eR: 1.6, hL: -0.3, hR: -0.3, lift: abs(sin(t * 7)) * 0.2, nod: -0.05 } : t < 5.5 ? JAB(Math.floor(t / 0.15) % 2 === 0) : t < 5.75 ? { lL: 1, kL: -1.6, lR: 0.6, kR: -1.4, bow: 0.4 } : t < 6.4 ? { spin: 2 * PI, lR: 1.65, kR: 0, bow: -0.4, lift: 0.5, aL: 0.8, aR: -0.6, oL: 0.6, oR: 0.6, lL: 0.5, kL: -1.3 } : { spin: 2 * PI, aL: 2.7, aR: 2.7, lift: abs(sin(t * 7)) * 0.3 }, x: d * near * 0.95, mood: t > 4.3 && t < 6.3 ? "fierce" : "happy", snap: 26 },
          to: t > 6 ? fall(6) : { pose: jabs.some((h) => hit(h, 0.15)) ? HURT : on ? { aL: 0.8, aR: 0.8, oL: 1.1, oR: 1.1, bow: -0.3, nod: -0.4, eL: 0.3, eR: 0.3, roll: sin(t * 30) * 0.05 } : gay ? { aR: -0.35, oR: 0.75, eR: 1.05, hR: -0.6, roll: -0.16 + sass * 0.1, tilt: 0.2 + sass * 0.08, aL: 1.1, eL: 1.9 + sass * 0.35, hL: 0.7, oL: 0.3, twist: -0.3 + sass * 0.15, lL: 0.3, kL: -0.25 } : SCARED, mood: gay && !on ? "sassy" : undefined, snap: 18 },
        };
      }
      case "time": {
        // One Time, two Times, one much bigger Time. Then he vapes on you.
        const { twin, both, frame } = this.pair!;
        const C = bx - d * 0.35;
        const cut = 1.15, fuse = 6.95, back = 11.05;
        const apart = step(cut, cut + 0.45, t);
        const dance = step(4.75, 5.1, t);
        const lean = step(6.3, 6.5, t);
        const half = lerp(lerp(0, 0.92, apart), lerp(1.05, 0.66, step(4.9, 6.3, t)), dance);
        const mx = C + d * half, tx = C - d * half;
        // Which hand is towards the other one: they both face the front row, so left is right.
        const inner = (x: number): "L" | "R" => (x < C ? "L" : "R");
        const move = (x: number): Q => {
          const n = inner(x), out = n === "L" ? "R" : "L";
          const arm = (s: "L" | "R", a: number, o: number, e: number, h = 0): Q => ({ [`a${s}`]: a, [`o${s}`]: o, [`e${s}`]: e, [`h${s}`]: h });
          const side = n === "L" ? 1 : -1;
          // Away, across, and together.
          if (t < 5.5) return { ...arm(out, 0.1, 1.5, 0.05), ...arm(n, 1.5, -0.75, 0.25), roll: -side * 0.08, look: -side * 0.5, spin: 1.15, split: 0.1 };
          if (t < 6.3) { const hop = abs(sin((t - 5.5) * 7.8)); return { ...arm(n, 0.1, 1.5, 0.05), ...arm(out, 1.5, -0.75, 0.25), roll: side * 0.1, look: side * 0.6, spin: 1.15, [`l${n}`]: hop * 0.7, [`k${n}`]: -hop * 1.1 }; }
          return { ...arm(n, 0.2, 2.2, 0.2), ...arm(out, 0.2, 2.6, 0.9, 0.5), roll: side * 0.42, look: side * 0.4, tilt: side * 0.15, spin: 1.15, split: 0.42 };
        };
        const flag = (x: number): Q => {
          const s = x < C ? "R" : "L";
          const o = x < C ? "L" : "R";
          return { [`a${s}`]: 1.15, [`o${s}`]: 0.75, [`e${s}`]: 0.75 + sin(t * 5 + x) * 0.18, [`a${o}`]: 0.2, [`o${o}`]: 0.75, [`e${o}`]: 1.05, [`h${o}`]: -0.7, spin: 1.05, roll: sin(t * 2.6 + x) * 0.06, split: 0.14 };
        };
        const fold: Q = { ...FOLD, spin: 1.05, nod: -0.06 };
        const pose = (x: number) => (t < cut ? fold : t < 4.75 ? flag(x) : move(x));
        const touch = new THREE.Vector3(C, me.look.tall * SCALE * 0.86, 0.12);
        const fingers = (r: Rig, x: number) => (lean > 0.02 && t < fuse ? [this.bring(r, inner(x) === "L" ? "handL" : "handR", touch, lean)] : undefined);

        twin.root.visible = t > cut && t < fuse;
        if (twin.root.visible) {
          const q = poseFrom(pose(tx));
          applyPose(twin, q, 16, dt, { mood: lean > 0.5 ? "fierce" : "happy", time: time + 2, talk: (t > 1.5 && t < 3) || t > 4.7, face: d, x: tx, y: 0, feel: 0.5, reach: fingers(twin, tx) });
        }
        if (this.first("cut", t > cut)) { fx.ring(C, 1.3, 0.2, 0xffe08a, 6); fx.spark(C, 1.4, 0.4, 0xffd45a, 34, 7); fx.shake(0.5); }
        if (t > 4.9 && t < fuse && Math.random() < dt * 60) fx.puff(C + (Math.random() - 0.5) * 2.6, Math.random() * 0.5, 0.3, [0xffe27a, 0xfff6c8, 0xffb02e][Math.floor(Math.random() * 3)], 0.22, 0.6, [0, 3 + t - 4.9, 0], -0.2);
        if (this.first("fuse", t > fuse)) {
          fx.shake(1.3); fx.ring(C, 1.5, 0.3, 0xffffff, 11); fx.ring(C, 0.15, 0, 0xffd45a, 9); fx.spark(C, 1.6, 0.4, 0xffe9a0, 70, 11);
          for (let q = 0; q < 26; q += 1) fx.puff(C + (Math.random() - 0.5) * 1.3, 0.3 + Math.random() * 2.6, 0.5, [0xfff6d0, 0xffd45a, 0xffffff][q % 3], 0.75, 0.5, [(Math.random() - 0.5) * 5, (Math.random() - 0.3) * 4, 1], 1.6);
        }

        // Bigger.
        const big = t > fuse && t < back;
        both.root.visible = big;
        const draw = step(7.6, 8, t) * (1 - step(8.7, 8.95, t));
        const blow = t > 8.95 && t < 10.3;
        const grown = GIANT * (0.7 + 0.3 * step(fuse, fuse + 0.28, t) + sin(min(1, (t - fuse) / 0.5) * PI) * 0.06);
        if (big) {
          frame.scale.setScalar(grown);
          const lips = this.mouth(both).addScaledVector(this.ahead(d), 0.06);
          const q: Q = t < 7.55 ? { aL: 0.5, aR: 0.5, oL: 0.95, oR: 0.95, eL: 1.25, eR: 1.25, hL: 0.5, hR: 0.5, bow: -0.16, nod: -0.12, split: 0.24, spin: 0.5 }
            : t < 8.95 ? { aL: 0.2, oL: 0.75, eL: 1.05, hL: -0.7, aR: 1.1, eR: 1.9, oR: 0.2, bow: -0.06 - draw * 0.12, nod: -0.05 - draw * 0.16, split: 0.18, spin: 0.45 }
              : blow ? { aL: -0.2, oL: 0.6, eL: 0.6, aR: 0.3, oR: 0.5, eR: 1.1, bow: 0.42, nod: -0.14, split: 0.2, lL: 0.4, kL: -0.35, lR: -0.35 }
                : { aL: 0.2, oL: 0.75, eL: 1.05, hL: -0.7, aR: 0.9, eR: 1.6, oR: 0.4, nod: -0.1, split: 0.18, spin: 0.35, roll: 0.06 };
          // The hand goes to the mouth in his own, smaller, measurements.
          const grip = this.bring(both, "handR", lips.clone().add(new THREE.Vector3(0, -0.15 * grown, 0)), draw);
          grip.to.divideScalar(grown);
          applyPose(both, poseFrom(q), 14, dt, { mood: blow ? "fierce" : "smug", time, talk: blow, face: d, x: C / grown, y: 0, feel: 0.4, reach: draw > 0.02 ? [grip] : undefined });
        }
        if (t > 8.05 && t < 8.7 && Math.random() < dt * 24) { const m = this.mouth(both); fx.puff(m.x + d * 0.1, m.y - 0.12, m.z + 0.15, 0x7dffd9, 0.07, 0.35, [0, 0.4, 0], 0.4); }
        if (blow) {
          const m = this.mouth(both, this.a);
          const far = vx - m.x;
          for (let q = 0; q < 3; q += 1) if (Math.random() < dt * 60) {
            const v = 7 + Math.random() * 3;
            const life = abs(far) / v + 0.35;
            fx.puff(m.x + d * 0.15, m.y - 0.02, m.z + 0.12, [0xf4f0ff, 0xdfe6f5, 0xffffff][q], 0.2 + Math.random() * 0.16, life, [d * v, (1.2 - m.y) / life + (Math.random() - 0.5) * 1.6, (0.2 - m.z) / life + (Math.random() - 0.5) * 1.2], 2.4);
          }
          fx.shake(0.2);
        }
        if (this.first("gone", t > 9.9)) { fx.shake(1.2); fx.ring(vx, 1.3, 0, 0xffffff, 8); for (let q = 0; q < 14; q += 1) fx.puff(vx + (Math.random() - 0.5), 0.5 + Math.random() * 1.6, 0.2, 0xeef0fa, 0.6, 0.9, [d * (2 + Math.random() * 4), 1 + Math.random(), 0], 1.8); }
        if (this.first("back", t > back)) for (let q = 0; q < 18; q += 1) fx.puff(lerp(C, bx, Math.random()) + (Math.random() - 0.5) * 0.8, 0.2 + Math.random() * 2.4, 0.4, 0xf4f0ff, 0.6, 0.7, [0, 1.2, 0], 1.6);
        if (this.first("bump", t > 11.35)) { fx.shake(0.7); fx.ring(vx, 0.12, 0, 0xffe9d0, 4); }

        this.late = () => {
          // Two are in there, but only one of him is showing.
          me.root.visible = !big;
          for (const [n, r, x] of [["syria", twin, tx], ["spain", me, mx]] as const) {
            const pole = this.things[n];
            const up = step(1.35, 1.6, t) * (1 - step(4.55, 4.75, t));
            pole.visible = up > 0.02;
            if (!pole.visible) continue;
            const s = x < C ? -1 : 1;
            this.palm(r, x < C ? "handR" : "handL", pole.position);
            pole.scale.setScalar(up * 0.8);
            pole.rotation.set(0.05, 0, -s * (0.16 + sin(t * 5 + x) * 0.13));
            const cloth = this.cloths[n];
            // Always flies away from its owner, and never shows its back.
            const g = cloth.geometry.attributes.position;
            for (let i = 0; i < g.count; i += 1) { const u = (i % 15) / 14; g.setXYZ(i, s * u * 0.78, g.getY(i), sin(u * 7 - t * 9) * 0.055 * u); }
            const uv = cloth.geometry.attributes.uv;
            if (cloth.userData.s !== s) { cloth.userData.s = s; for (let i = 0; i < uv.count; i += 1) { const u = (i % 15) / 14; uv.setX(i, s > 0 ? u : 1 - u); } uv.needsUpdate = true; }
            g.needsUpdate = true;
            cloth.geometry.computeVertexNormals();
          }
          const vape = this.things.vape;
          vape.visible = big && t > 7.5;
          if (vape.visible) {
            this.palm(both, "handR", vape.position);
            vape.scale.setScalar(grown);
            vape.rotation.set(0, -d * 0.6, draw * d * 0.3);
          }
        };

        // Leans into it, leaves, and comes down again later.
        const away = t - 9.9;
        const gust = step(9, 9.4, t);
        return {
          by: { pose: big ? {} : t > back ? { ...FOLD, nod: -0.1 } : pose(mx), x: (t > back ? bx : t < cut ? lerp(bx, C, step(0.6, cut, t)) : mx) - bx, mood: lean > 0.5 ? "fierce" : "smug", snap: 16, reach: fingers(me, mx) },
          to: away > 0
            ? t < 10.95 ? { pose: LYING, x: d * away * 9, y: 0.4 + away * 5.2, mood: "shocked" } : t < 11.35 ? { pose: LYING, x: 0, y: 7 * (1 - ((t - 10.95) / 0.4) ** 2), mood: "shocked" } : { pose: LYING, x: 0, y: 0, mood: "dizzy" }
            : { pose: gust > 0.05 ? { bow: 0.35, nod: 0.1, aL: 1.9, aR: 1.9, eL: 1.5, eR: 1.5, hL: -0.3, hR: -0.3, lL: 0.5, kL: -0.5, lR: -0.5, roll: sin(t * 34) * 0.06 } : t > fuse ? SCARED : t > 1.6 ? { tilt: 0.2, nod: -0.05, aR: 0.9, eR: 2.2, hR: -0.2 } : { tilt: 0.1 }, x: d * gust * 0.35, mood: t > fuse ? "scared" : t > 1.5 ? "shocked" : "calm" },
        };
      }
      case "moses": {
        hand(me, "handR", this.a);
        if (t < 2.4) this.show("phone", this.a.x, this.a.y + 0.1, this.a.z + 0.05, 0, d * 0.6, 0.25, 1);
        else this.things.phone.visible = false;
        const volley = t > 3.5 && t < 5.15;
        this.boys.forEach((r, i) => {
          const go = step(2.1 + i * 0.12, 3.15 + i * 0.08, t);
          const off = step(6.5, 7.4, t);
          const front = i % 2 === 0;
          const stand = X - d * (1.75 + Math.floor(i / 2) * 1.25);
          const x = lerp(X - d * 9.5, stand, go) - d * off * 8;
          const z = front ? 1.15 : -1.25;
          const moving = (go > 0.01 && go < 0.98) || (off > 0.02);
          r.root.visible = go > 0.01 && off < 0.98;
          const st = t * 13 + i;
          const kneel = front && !moving && t > 3.2;
          const shot = volley && Math.floor(t * 14 + i * 1.7) % 3 === 0;
          const last = hit(5.65, 0.14);
          const q: Q = moving ? { lL: sin(st) * 0.8, lR: -sin(st) * 0.8, kL: -max(0, cos(st)) * 1.4 - 0.2, kR: -max(0, -cos(st)) * 1.4 - 0.2, bow: 0.25, aL: 1.1, aR: 0.8, eL: 1.1, eR: 1.5 }
            : t > 5.9 ? { aR: 2.1, eR: 2.3, oR: 0.5, bow: -0.05 }
              : { aL: 1.5, eL: 0.25, oL: -0.25, aR: 1.25, eR: 1.1, oR: 0.2, twist: -0.25, bow: (shot || last ? 0.02 : 0.1), nod: 0.08, ...(kneel ? { lL: 1.45, kL: -1.5, lR: -0.1, kR: -1.5 } : { lL: 0.35, kL: -0.3, lR: -0.35, kR: -0.1 }) };
          applyPose(r, poseFrom(q), 16, dt, { mood: "fierce", time: time + i, talk: false, face: d, x, y: 0, z, turn: off > 0.02 ? PI : 0, show: { pose: poseFrom(q), snap: 16, key: moving ? "run" : kneel ? "kneel" : t > 5.9 ? "salute" : "aim", feet: moving ? "gait" : kneel ? "free" : "plant", phase: st } });
          const gun = this.guns[i];
          gun.visible = r.root.visible;
          hand(r, "handR", this.a); hand(r, "handL", this.b);
          gun.position.copy(this.a).lerp(this.b, 0.45);
          gun.position.y += 0.08;
          if (moving || t > 5.9) this.b.y += 0.3;
          else this.b.set(gun.position.x + d, gun.position.y - (kneel ? -0.05 : 0.04), gun.position.z + (front ? -0.35 : 0.35));
          gun.lookAt(this.b);
          this.flashes[i].visible = shot || last;
          this.flashes[i].scale.setScalar(0.7 + Math.random() * 0.7);
          this.flashes[i].rotation.z = Math.random() * 6;
          const tr = this.tracers[i];
          tr.visible = shot || last;
          if (tr.visible) {
            const gx = gun.position.x + d * 1.2;
            const L = abs(vx - gx);
            tr.position.set((gx + vx) / 2, lerp(gun.position.y, 1.5, 0.5) + 0.04, z / 2);
            tr.scale.set(L, 1, 1);
            tr.rotation.set(0, Math.atan2(z, vx - gx) , 0);
            if (Math.random() < 0.6) fx.spark(vx - d * 0.2, 1 + Math.random() * 1.2, 0.3, 0xffc05a, 2, 5);
            fx.shake(0.12);
          }
        });
        if (this.first("last", t > 5.7)) { fx.shake(1); fx.spark(vx, 1.6, 0.3, 0xffb040, 50, 10); for (let i = 0; i < 12; i += 1) fx.puff(vx + (Math.random() - 0.5) * 2, 0.4 + Math.random() * 1.5, 0.4, 0xb8a890, 1, 1.3, [d, 0.7, 0], 1.6); }
        return {
          by: { real: t < 2.4 ? { clip: "phone", u: 0.1 + t * 0.35, parts: { head: 0.5 } } : undefined, pose: t < 2.4 ? { aR: 1.5, eR: 1.95, hR: 0.1, oR: 0.2, tilt: -0.14, aL: 0.1, roll: sin(t * 2) * 0.05, lL: 0.2, nod: 0.05 } : t < 5.9 ? { aL: 1.55, eL: 0, oL: -0.05, twist: -0.35, aR: 0.1, bow: 0.05 } : { aR: 2.1, eR: 2.3, oR: 0.5, bow: -0.06 }, x: -d * 0.35, mood: t < 2.4 ? "calm" : t < 5.9 ? "fierce" : "proud", snap: 14 },
          to: t > 5.7 ? fall(5.7) : { pose: volley && t > 3.6 ? { ...HURT, roll: sin(t * 31) * 0.16, twist: sin(t * 27) * 0.35, aL: 1 + sin(t * 23) * 0.5, aR: 1 - sin(t * 25) * 0.5, lift: abs(sin(t * 15)) * 0.1 } : t > 2.7 ? { aL: 2.8, aR: 2.8, oL: 0.25, oR: 0.25, eL: 0.3, eR: 0.3, bow: -0.05 } : { tilt: 0.12, aL: 0.4, eL: 1.2 }, mood: t < 2.5 ? "calm" : "shocked", snap: 26 },
        };
      }
      case "assel": {
        [2, 2.9].forEach((h, i) => {
          const k = (t - (h - 0.45)) / 0.45;
          const n = `ni${i}`;
          const m = this.things[n];
          if (!m) return;
          m.visible = k > 0 && t < 4.9;
          if (k <= 0) return;
          const land = i ? 2.85 : 0.95;
          const squash = t > h ? max(0, 0.25 - (t - h)) * 1.2 : 0;
          this.show(n, vx + (i ? d * 0.12 : 0), k < 1 ? lerp(10, land, k * k) : land + sin(min(1, (t - h) / 0.2) * PI) * 0.12, 0, 0, i ? -0.1 * d : 0.08 * d, k < 1 ? (1 - k) * 0.4 : i ? 0.05 : -0.03, 1);
          m.scale.set(1 + squash, 1 - squash, 1 + squash);
          if (this.first(n, k >= 1)) { fx.shake(1.2); fx.ring(vx, 0.15, 0, 0xff3a3a, 9); fx.spark(vx, 1, 0.5, 0xffcf4a, 40, 9); for (let q = 0; q < 10; q += 1) fx.puff(vx + (Math.random() - 0.5) * 2.4, 0.3, 0.6, 0xd8b8a0, 0.9, 1, [(Math.random() - 0.5) * 4, 0.6, 0], 1.6); }
        });
        return {
          by: { pose: t < 1.2 ? { aL: 2.4, oL: 0.5, eL: 0.4 + sin(t * 14) * 0.35, aR: 0.2, tilt: 0.12, bow: 0.05 } : t < 2 ? { aL: 2.9, aR: 2.9, oL: 0.2, oR: 0.2, eL: 0.2, eR: 0.2, bow: -0.2, nod: -0.3 } : t < 3.3 ? { aL: 1.2, aR: 1.2, eL: 0.2, eR: 0.2, bow: 0.4, lL: 0.6, kL: -0.9, lR: -0.4, kR: -0.4 } : { bow: 0.45, nod: 0.15, aL: 0.9, aR: 0.9, eL: 1.7, eR: 1.7, hL: -0.75, hR: -0.75 }, x: -d * 0.3, mood: t < 1.2 ? "happy" : t < 3.3 ? "fierce" : "smug", snap: 22 },
          to: t > 1.95 ? { pose: LYING, mood: "out", snap: 30, y: 0 } : { pose: t < 1.4 ? { aL: 2.3, oL: 0.5, eL: 0.5 + sin(t * 12) * 0.3, tilt: -0.1 } : { nod: -0.6, bow: -0.15, aL: 1.9, aR: 1.9, eL: 1.2, eR: 1.2 }, mood: t < 1.4 ? "happy" : "shocked" },
        };
      }
      case "bus": {
        // He does not look round. It has never been late for him.
        const one = 4.05, two = 6.55, speed = 17;
        const bus = this.things.bus;
        const passes: [number, 1 | -1][] = [[one, d as 1 | -1], [two, -d as 1 | -1]];
        const now = passes.find(([h]) => t > h - 0.85 && t < h + 0.95);
        bus.visible = Boolean(now);
        if (now) {
          const [h, way] = now;
          const nose = vx - way * 0.35 + way * (t - h) * speed;
          this.show("bus", nose, abs(sin(t * 30)) * 0.03, -0.95, 0, way === 1 ? 0 : PI, 0);
          if (Math.random() < dt * 60) fx.puff(nose - way * (3 + Math.random() * 3), 0.2, 0.2, 0xd8c8b8, 0.4, 0.7, [-way * 2, 0.6, 0.6], 1.4);
        }
        const beep = passes.some(([h]) => t > h - 0.75 && t < h - 0.1);
        if (beep) this.show("honk", X - (t < 5 ? d : -d) * 2.2, 2.75 + sin(t * 40) * 0.05, 0.4, 0, 0, 0, 1 + sin(t * 40) * 0.08); else this.things.honk.visible = false;
        passes.forEach(([h], i) => { if (this.first(`bus${i}`, t > h)) { fx.shake(1.3); fx.ring(vx, 1.2, 0, 0xffe14a, 6); fx.spark(vx, 1.3, 0.2, 0xffe14a, 36, 9); for (let q = 0; q < 4; q += 1) fx.star(vx, 1.8, 0.2, (Math.random() - 0.5) * 5, 3 + Math.random() * 2, 1); } });
        // Up over the roof, and down where they started.
        const fly = (h: number, len: number, high: number) => max(0, sin(min(1, max(0, (t - h) / len)) * PI)) * high;
        const front = step(1.2, 2, t);
        const up1 = t > one && t < one + 1.05, sat = t > 5.55 && t < two;
        return {
          by: { pose: t < 1.2 ? { aL: 1.25, eL: 1.75, oL: 0.1, aR: 0.1, nod: 0.22, tilt: 0.1 } : t < 3 ? { ...FOLD, nod: -0.05, spin: 0.35 } : t < 3.5 ? { ...FOLD, aR: 1.5, eR: 0.15, oR: 0.4, hR: 0, spin: 0.35 } : t < 7.2 ? { ...FOLD, bow: -0.08, tilt: 0.1, spin: 0.55 } : { aL: 2, eL: 0.4, oL: 0.35, aR: -0.3, oR: 0.7, eR: 1.05, hR: -0.6, spin: 0.5 }, z: front * 0.95, mood: "smug", snap: 14 },
          to: t > two ? { ...fall(two), x: -d * min(0.5, (t - two) * 2), y: fly(two, 1.1, 2.4), z: -0.5 }
            : up1 ? { pose: { pitch: 1.25, spin: (t - one) * 9, aL: 2.4, aR: 2.2, oL: 1, oR: 1, lL: 0.8, lR: -0.4, kL: -0.8, kR: -0.6 }, y: fly(one, 1.05, 2.2), z: -0.5, mood: "shocked", snap: 40 }
            : t > one && !sat ? { pose: LYING, z: -0.5, mood: "out", snap: 24 }
            : sat ? { pose: { bow: 0.5, nod: 0.3, aR: 1.7, eR: 2.2, hR: -0.3, aL: 0.4, lL: 0.35, kL: -0.7, lR: -0.1, kR: -0.6, roll: sin(t * 5) * 0.12 }, z: -0.5, mood: t > two - 0.7 ? "shocked" : "dizzy", snap: 9 }
            : { pose: t < 1.4 ? { tilt: 0.12 } : t < 3.1 ? { aR: 1.3, eR: 2, oR: 0.1, hR: -0.3, nod: 0.25, tilt: -0.1 } : { ...SCARED, twist: 0.4, look: 0.8 }, z: -0.5 * front, mood: t < 1.4 ? "calm" : t < 3.1 ? "smug" : "shocked" },
        };
      }
      case "ban": {
        // The people have voted. Three times, to be sure.
        const blows = [4.55, 5.25, 5.95];
        for (let i = 0; i < 10; i += 1) {
          const k = (t - 1.05 - i * 0.2) / 1.5;
          const m = this.things[`chat${i}`];
          if (k > 0 && k < 1) this.show(`chat${i}`, bx + (i % 2 ? 1 : -1) * (0.55 + (i % 3) * 0.35) + sin(t * 4 + i) * 0.05, 1.1 + k * 2, 0.6, 0, 0, 0, min(1, k * 6) * (1 - step(0.8, 1, k)) + 0.01); else m.visible = false;
        }
        const grown = step(3.1, 3.8, t) * (1 - step(7.1, 7.4, t));
        // Wound up behind him, down, and up again.
        const swing = blows.reduce((v, h) => max(v, t < h ? step(h - 0.16, h, t) : 1 - step(h + 0.12, h + 0.45, t)), 0);
        const down = t > 5.95 ? 1 : swing;
        const sunk = blows.reduce((n, h) => n + step(h - 0.02, h + 0.05, t), 0) * 0.5;
        const pop = t > 6.75;
        const tall = you.look.tall * SCALE;
        blows.forEach((h, i) => { if (this.first(`b${i}`, t > h)) { fx.shake(0.8 + i * 0.25); fx.ring(vx, 0.15, 0, 0xff3a3a, 5 + i * 2); fx.star(vx, tall - i * 0.5, 0.3, d, 2, 1); fx.star(vx, tall - i * 0.5, 0.3, -d, 2.4, 1); for (let q = 0; q < 6; q += 1) fx.puff(vx + (Math.random() - 0.5) * 1.2, 0.15, 0.4, 0xc8b8a8, 0.5, 0.8, [(Math.random() - 0.5) * 4, 1, 0.5], 1.3); } });
        if (this.first("pop", pop)) { fx.spark(vx, 0.4, 0.3, 0xffe14a, 20, 7); fx.shake(0.4); }
        this.late = () => {
          const m = this.things.hammer;
          m.visible = grown > 0.02;
          if (!m.visible) return;
          this.palm(me, "handR", this.a).add(this.palm(me, "handL", this.b)).multiplyScalar(0.5);
          m.position.copy(this.a);
          // From over his shoulder, to flat on top of them.
          const top = max(0.32, tall - sunk + 0.36);
          const reach = Math.atan2(top - this.a.y, abs(vx - this.a.x));
          const angle = lerp(2.25, reach, down);
          m.position.addScaledVector(this.b.set(d * cos(angle), sin(angle), 0), -0.12);
          m.rotation.set(0, 0, d * (angle - PI / 2));
          const far = Math.hypot(vx - this.a.x, top - this.a.y);
          m.scale.setScalar(grown * lerp(1, far / 1.95, down));
        };
        return {
          by: { pose: t < 1.2 ? { aL: 2.3, oL: 0.6, eL: 0.5, aR: 2.3, oR: 0.6, eR: 0.5, spin: 0.55, bow: -0.05 } : t < 3 ? { aL: 1.5 + sin(t * 9) * 0.35, oL: 0.6, eL: 1.7, aR: 1.5 - sin(t * 9) * 0.35, oR: 0.6, eR: 1.7, spin: 0.55, nod: -0.1 } : t < 7 ? { aL: lerp(2.7, 1.35, down), aR: lerp(2.9, 1.35, down), eL: lerp(1.3, 0.25, down), eR: lerp(1.3, 0.25, down), oL: -0.1, oR: -0.1, bow: lerp(-0.25, 0.45, down), lL: 0.55, kL: -0.5, lR: -0.4, kR: -0.2 } : { aL: 1.45, eL: 1.5, oL: 0.4, hL: 0.2, aR: 1.45, eR: 1.5, oR: 0.4, hR: 0.2, split: 0.18, spin: 0.6, roll: sin(t * 5) * 0.06 }, x: d * 0.55 * step(3, 3.8, t) * (1 - step(7, 7.5, t)), mood: t > 3.9 && t < 6.5 ? "fierce" : "happy", snap: t > 3.8 && t < 6.5 ? 34 : 14 },
          to: pop ? { ...fall(6.75), y: max(0, sin(min(1, (t - 6.75) / 0.6) * PI)) * 1.5 } : { pose: t < 1.5 ? { tilt: 0.15 } : t < 3.1 ? { aL: 0.8, aR: 0.8, oL: 0.8, oR: 0.8, eL: 1.2, eR: 1.2, hL: 0.7, hR: 0.7, nod: -0.05 } : t < blows[0] ? { nod: -0.5, bow: -0.15, aL: 2, aR: 2, eL: 1.3, eR: 1.3 } : { aL: 0.05, aR: 0.05, oL: 0.02, oR: 0.02, eL: 0.05, eR: 0.05, nod: 0.1, tilt: sin(t * 20) * 0.15 }, y: -sunk, mood: t < 1.5 ? "calm" : t < blows[0] ? "shocked" : "dizzy", snap: 22 },
        };
      }
      case "gift": {
        // It is the thought that counts. The thought was Hafsa.
        const punches = [5.05, 5.5, 6.1], pop = 3.95, home = 7.5;
        const put = step(1.3, 1.95, t), size = (0.75 + put * 0.8) * step(0.2, 0.5, t) * (1 - step(8.8, 9.2, t)) || 0.001;
        // At the back, out of everybody's way.
        const gx = lerp(bx + d * 0.55, X - d * 0.3, put), gz = lerp(0.12, -0.75, put);
        const gy = lerp(1.05, 0, put) + sin(put * PI) * 0.3;
        const alive = (t > 2.7 && t < pop) || (t > home + 0.15 && t < home + 0.7);
        const shaking = alive ? sin(t * 55) * 0.05 : 0, tall = you.look.tall * SCALE;
        this.show("box", gx, gy, gz, 0, 0.2 + shaking, shaking, size);
        // Up in the air for as long as she is out, and back on top of her.
        const off = step(pop - 0.05, pop + 0.3, t) * (1 - step(home, home + 0.18, t));
        this.show("lid", gx - d * off * 0.75, gy + 0.64 * size * (1 - off) + off * 0.06 + sin(off * PI) * 1.3, gz + off * 0.75, 0, 0.2 + shaking + off * 5, shaking * 2 + sin(off * PI) * 2, size);
        const pal = this.friend;
        if (pal) {
          // One jump out, and one jump back.
          const go = step(pop + 0.12, pop + 0.5, t), back = step(home - 0.65, home - 0.27, t), inside = 1 - step(pop, pop + 0.2, t) + step(home - 0.27, home - 0.04, t);
          const out = go * (1 - back), air = max(sin(min(1, max(0, (t - pop) / 0.5)) * PI), sin(min(1, max(0, (t - home + 0.65) / 0.6)) * PI));
          pal.root.visible = t > pop && t < home;
          const jab = punches.findIndex((h) => t > h - 0.13 && t < h + 0.2);
          const cock = t > 5.75 && t < 5.97;
          const q: Q = air > 0.02 ? { aL: 2.5, aR: 2.5, oL: 0.4, oR: 0.4, lL: 1, lR: 0.6, kL: -1.4, kR: -1.2, bow: 0.1 }
            : t < 4.9 ? { aR: 1.7, eR: 2, hR: -0.25, aL: 0.1, nod: -0.05, bow: -0.05 }
              : jab === 2 ? { aR: 2.75, eR: 0.35, twist: 0.7, bow: -0.2, lift: 0.18, lL: 0.4, kL: -0.4, lR: -0.4 }
                : jab >= 0 ? JAB(jab === 0)
                  : cock ? { aR: -0.4, eR: 1.7, twist: -0.6, bow: 0.45, lL: 0.7, kL: -1, lR: -0.1, kR: -0.9 }
                    : t < 6.3 ? { aL: 1.2, aR: 1.1, eL: 1.9, eR: 1.9, bow: 0.12, lL: 0.35, kL: -0.4, lR: -0.35, kR: -0.3 }
                      : { aL: 1.05, aR: 1.05, eL: 1.5 + sin(t * 16) * 0.35, eR: 1.5 - sin(t * 16) * 0.35, hL: -0.5, hR: -0.5, nod: -0.05 };
          applyPose(pal, poseFrom(q), 26, dt, { mood: t > 4.9 && t < 6.3 ? "fierce" : "smug", time, talk: (t > 4.35 && t < 4.95) || (t > 6.35 && t < 6.8), face: d as 1 | -1, x: lerp(gx, vx - d * 0.98, out), y: -1.75 * inside + air * 1.15, z: lerp(gz, 0.05, out) });
          if (this.first("out", t > pop)) { fx.shake(0.7); fx.ring(gx, 1, 0.1, 0xff4fa0, 5); RAINBOW.forEach((c) => fx.spark(gx, 1.1, 0, c, 6, 7)); }
          if (this.first("shut", t > home + 0.12)) { fx.shake(0.35); fx.star(gx, 1.2, 0.2, 1, 2, 0.8); fx.star(gx, 1.2, 0.2, -1, 2, 0.8); for (let i = 0; i < 6; i += 1) fx.puff(gx + (Math.random() - 0.5) * 1.2, 0.2, gz + 0.7, 0xffc8e4, 0.35, 0.7, [(Math.random() - 0.5) * 3, 0.8, 0], 1); }
        }
        const k = (t - pop) / 0.9;
        if (k > 0 && k < 1) this.show("tada", gx, 2.55 + k * 0.35, 0.5, 0, 0, 0, min(1, k * 8) * (1 - step(0.75, 1, k)) + 0.01); else this.things.tada.visible = false;
        punches.forEach((h, i) => { if (this.first(`p${i}`, t > h)) { fx.shake(0.5 + i * 0.3); fx.ring(vx - d * 0.2, tall * 0.85, 0.3, 0xffe14a, 3 + i * 2); fx.star(vx, tall * 0.88, 0.3, d * 2, 2, 1); fx.spark(vx - d * 0.2, tall * 0.85, 0.3, 0xffd23f, 12 + i * 12, 7); } });
        const lean = step(2.2, 2.8, t) * (1 - step(pop, pop + 0.15, t));
        const struck = punches.slice(0, 2).some((h) => hit(h, 0.28));
        return {
          by: { pose: t < 1.3 ? { aL: 1, aR: 1, eL: 1.05, eR: 1.05, oL: 0.1, oR: 0.1, lift: abs(sin(t * 8)) * 0.1 } : t < 2 ? { bow: 0.7, aL: 0.9, aR: 0.9, eL: 0.3, eR: 0.3, kL: -0.6, kR: -0.6, lL: 0.4, lR: 0.4 } : t < pop ? { aL: 1.2, aR: 1.2, eL: 2, eR: 2, hL: -0.7, hR: -0.7, lift: abs(sin(t * 9)) * 0.08, tilt: 0.15 } : t < 4.9 ? { aL: 1.5, aR: 1.5, oL: 1, oR: 1, eL: 0.4, eR: 0.4, hL: 0.4, hR: 0.4, spin: 0.35, lift: abs(sin(t * 8)) * 0.1 } : t < 6.6 ? { aL: 1.9, aR: 1.9, eL: 2.1, eR: 2.1, hL: -0.35, hR: -0.35, bow: 0.12, nod: 0.12 } : t < 7.7 ? { aL: 2.5, aR: 2.5, oL: 0.4, oR: 0.4, lift: abs(sin(t * 7)) * 0.22, spin: 0.4 } : { aL: 2.2, oL: 0.45, eL: 0.6 + sin(t * 13) * 0.35, aR: 0.2, tilt: 0.12, spin: 0.25 }, x: -d * 0.3 * put, mood: t > 5 && t < 6.6 ? "scared" : "happy", snap: 18 },
          to: t > 6.1 ? { ...fall(6.1), y: max(0, sin(min(1, (t - 6.1) / 0.85) * PI)) * 1.5, x: d * min(0.8, (t - 6.1) * 1.3) } : { pose: struck ? { ...HURT, bow: -0.55, nod: -0.7 } : t < 1.6 ? { tilt: 0.12 } : t < 2.2 ? { aL: 1.6, aR: 1.6, eL: 2, eR: 2, hL: -0.7, hR: -0.7, tilt: 0.18 } : t < pop ? { bow: 0.15 + lean * 0.35, nod: 0.25, aL: 0.6, aR: 0.6, eL: 0.9, eR: 0.9 } : t < punches[0] ? SCARED : { bow: 0.1, nod: 0.1, roll: sin(t * 9) * 0.16, aL: 0.4, aR: 0.5 }, x: struck ? d * 0.12 : 0, mood: t < 1.6 ? "calm" : t < 3.6 ? "happy" : t < 5.05 ? "shocked" : "dizzy", snap: 26 },
        };
      }
      case "rewind": {
        // [from, to, second of the scene it starts at, second it ends at]: forwards at the pace of life, backwards in a hurry.
        const reel: [number, number, number, number][] = [[1.2, 2.95, 0, 1.75], [2.95, 3.5, 1.75, 0], [3.5, 5.25, 0, 1.75], [5.25, 5.8, 1.75, 0], [5.8, 7.55, 0, 1.75], [7.55, 8.1, 1.75, 0]];
        const cut = reel.find(([p, q]) => t >= p && t < q);
        const back = Boolean(cut && cut[3] < cut[2]);
        const u = cut ? lerp(cut[2], cut[3], (t - cut[0]) / (cut[1] - cut[0])) : 0;
        const take = t < 3.5 ? 0 : t < 5.8 ? 1 : 2;
        const drop = 8.8, tall = you.look.tall * SCALE;
        const rise = step(0.7, 1.2, t);
        const dial = this.things.clock, k = step(8.5, drop, t);
        const fell = t > drop;
        this.show("clock", lerp(X, vx, step(8, 8.4, t)), fell ? lerp(tall, 0.12, min(1, (t - drop) * 5)) : lerp(2.35 * rise + 1.4 * step(8, 8.4, t), tall, k * k), lerp(-1.1, 0.1, step(8, 8.4, t)), fell ? -PI / 2 : lerp(0, -PI / 2, k), 0, fell ? sin(t * 26) * 0.1 * max(0, 1 - (t - drop) * 1.4) : 0, rise || 0.001);
        const hour = -u * 3.6 - (t > 8.1 ? (t - 8.1) * 14 : 0);
        for (const m of dial.children) m.rotation.z = m.name === "long" ? hour : hour / 12 - 0.9;
        if (back) { this.show("back", X, 3.55, 0.4, 0, 0, 0, 1 + sin(t * 30) * 0.06); if (Math.random() < dt * 60) fx.spark(vx + (Math.random() - 0.5) * 1.4, Math.random() * 2, 0.3, 0x59f3ff, 1, 2); } else this.things.back.visible = false;
        [1.9, 4.2, 6.5].forEach((h, i) => { if (this.first(`w${i}`, t > h)) { fx.shake(0.55); fx.ring(vx, 1.7, 0.2, 0xffffff, 3.4); fx.spark(vx, 1.7, 0.3, 0xffd23f, 16, 6); } });
        [2.95, 5.25, 7.55].forEach((h, i) => { if (this.first(`r${i}`, t > h)) { fx.ring(X, 2.3, -0.6, 0x59f3ff, 8); fx.shake(0.2); } });
        if (this.first("dong", fell)) { fx.shake(1.3); fx.ring(vx, 0.15, 0, 0xffc94a, 9); fx.spark(vx, tall, 0.3, 0xffc94a, 46, 9); fx.star(vx, tall, 0.4, 3, 3, 1.2); fx.star(vx, tall, 0.4, -3, 3, 1.2); }
        // The same second, three different ways. He has been practising.
        const wind: Q[] = [{ aR: 0.9, oR: 1.4, eR: 0.3, twist: -0.9 }, { aL: 1, aR: 0.6, eL: 1.8, eR: 1.6, lR: -0.6, kR: -1, twist: -0.4 }, { bow: 0.6, aR: -0.5, eR: 1.6, kL: -0.9, kR: -0.9, lL: 0.6, lR: 0.5, twist: -0.6 }];
        const blow: Q[] = [{ aR: 1.55, oR: 0.1, eR: 0.1, twist: 0.9, bow: 0.15 }, { lR: 1.7, kR: 0, bow: -0.45, aL: 0.4, aR: -0.4 }, { aR: 2.8, eR: 0.25, twist: 0.7, bow: -0.15, lift: 0.25 }];
        const near = d * step(0.1, 0.6, u) * 0.85 * (1 - step(1.1, 1.7, u) * (back ? 0 : 0.4));
        const over = back ? min(1, u / 1.6) : min(1, max(0, (u - 0.7) / 0.6)), hurt = back ? u > 0.1 : u > 0.7;
        return {
          by: { pose: t < 1.2 ? { aL: 1.25, eL: 1.75, oL: 0.05, nod: 0.25 } : t > 8.1 ? (fell ? { aL: 1.25, eL: 1.75, oL: 0.05, nod: 0.25, tilt: 0.1 } : { aR: 2.6, eR: 0.2, aL: 0.1, nod: -0.2 }) : u < 0.12 ? { aL: 0.3, aR: 0.3 } : u < 0.62 ? wind[take] : u < 1.05 ? blow[take] : { ...FOLD, bow: -0.05 }, x: t > 1.2 && t < 8.1 ? near : 0, mood: u > 0.1 && u < 1.05 ? "fierce" : "smug", snap: back ? 40 : 26 },
          to: fell ? { ...fall(drop), x: d * 0.1, y: 0 } : { pose: !hurt ? (t < 1.6 ? { tilt: 0.12 } : t > 3.4 ? { ...SCARED, twist: sin(t * 9) * 0.25 } : {}) : back ? { pitch: 1.35 * over, aL: 1.6 * over, aR: 1.5 * over, oL: 0.8 * over, oR: 0.8 * over, lL: 0.5 * over, lR: 0.7 * over, kL: -0.4 * over, kR: -0.6 * over } : u < 0.95 ? { pitch: 0.8, aL: 1.6, aR: 1.5, oL: 0.8, oR: 0.8, lL: 0.8, lR: 0.9, kL: -0.5, kR: -0.7 } : LYING, x: hurt ? d * over * 0.9 : 0, y: hurt ? sin(over * PI) * (take === 2 ? 1.5 : 0.7) : 0, mood: hurt ? "out" : t > 8.1 ? "scared" : t > 3.4 ? "shocked" : "calm", snap: back ? 40 : 20 },
        };
      }
      case "cook": {
        // Following a recipe is for short people.
        const bites = [4.9, 5.5, 6.1], boom = 6.9;
        const out = step(0.3, 0.7, t) * (1 - step(8.2, 8.6, t));
        const px = X - d * 0.45;
        const pot = this.things.cauldron;
        this.show("cauldron", px, 0, 0.25, 0, 0, sin(t * 17) * 0.015, out || 0.001);
        const peek = step(1.5, 2, t) * (1 - step(6.7, 6.9, t));
        this.show("stew", px, 0.6 + peek * 0.2 * out + sin(t * 4) * 0.02, 0.25, 0, d * (0.9 + sin(t * 1.7) * 0.4), sin(t * 3) * 0.12, out || 0.001);
        if (pot.visible && out > 0.9 && Math.random() < dt * 24) fx.puff(px + (Math.random() - 0.5) * 0.5, 0.95, 0.3, [0x8ef03a, 0x5cc22e, 0xb070ff][Math.floor(Math.random() * 3)], 0.13, 0.9, [0, 1, 0], 0.4);
        // Down for a spoonful, across, and in.
        const scoop = step(2.2, 2.7, t) * (1 - step(3, 3.4, t));
        const feed = step(3.4, 4.15, t) * (1 - step(4.55, 4.9, t));
        const holds = t > 1.6 && t < 5;
        const face = this.mouth(you);
        const idle = new THREE.Vector3(bx + d * 0.45, 1.6, 0.3), dip = new THREE.Vector3(px, 1.3, 0.28), lips = face.clone().add(new THREE.Vector3(-d * 0.42, 0.12, 0.08));
        const grip = idle.lerp(dip, scoop).lerp(lips, feed);
        const sick = step(4.6, 5.2, t), swell = step(6.2, boom, t);
        if (sick > 0 && t < boom && Math.random() < dt * (14 + swell * 50)) fx.puff(vx + (Math.random() - 0.5) * 0.8, 0.8 + Math.random() * 1.6, 0.35, [0x8ef03a, 0x5cc22e, 0xb070ff, 0xff8ad0][Math.floor(Math.random() * 4)], 0.16, 0.8, [0, 1.3, 0], 0.7);
        bites.forEach((h, i) => { if (this.first(`gulp${i}`, t > h)) { fx.shake(0.25 + i * 0.12); fx.ring(vx, 1.3, 0.3, [0x8ef03a, 0xb070ff, 0xff8ad0][i], 2.6 + i); } });
        if (this.first("boom", t > boom)) { fx.shake(1.4); fx.ring(vx, 0.15, 0, 0x8ef03a, 10); fx.ring(vx, 1.4, 0.2, 0xb070ff, 6); fx.spark(vx, 1.3, 0.3, 0x8ef03a, 50, 10); for (let q = 0; q < 16; q += 1) fx.puff(vx + (Math.random() - 0.5) * 1.6, 0.5 + Math.random() * 2, 0.3, [0x8ef03a, 0x5cc22e, 0xd8ff7a][q % 3], 0.8, 1.4, [(Math.random() - 0.5) * 4, 2, 0], 1.6); }
        this.late = () => {
          const hat = this.things.toque, head = me.bones?.head;
          hat.visible = Boolean(head) && t > 0.15;
          if (head) { const [, y, z] = (head.userData.eye as number[] | undefined) ?? [0, 0.03, 0.08]; head.updateWorldMatrix(true, false); head.localToWorld(hat.position.set(0, y + 0.13, z - 0.08)); head.getWorldQuaternion(hat.quaternion); hat.scale.setScalar(1.25 * step(0.15, 0.4, t) + 0.001); }
          const m = this.things.spoon;
          m.visible = holds;
          if (!holds) return;
          this.palm(me, "handR", m.position);
          this.b.set(d * lerp(0.35, 1, feed), lerp(-1, -0.12, feed), 0).normalize();
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.b);
        };
        return {
          by: { pose: t < 1.6 ? { aL: 0.9, aR: 0.9, oL: 0.7, oR: 0.7, eL: 0.9, eR: 0.9, spin: 0.35, nod: -0.05 } : t < 5 ? { aR: 1.1, eR: 0.7, aL: -0.35, oL: 0.75, eL: 1.05, hL: -0.6, bow: 0.1 + scoop * 0.25, lL: 0.3 * feed, lR: -0.3 * feed, kL: -0.3 * feed } : t < 7.5 ? { aL: 1.2, eL: 1.9, hL: -0.5, aR: 0.4, oR: 0.2, eR: 1.6, hR: -1, tilt: 0.15, bow: 0.05 } : { aR: 1.35, eR: 1.3, oR: 0.2, aL: 0.1, spin: 0.35, nod: -0.05 }, x: d * 0.35 * feed, mood: t < 5 ? "happy" : t < boom ? "calm" : t < 7.6 ? "shocked" : "proud", snap: 14, reach: holds ? [this.bring(me, "handR", grip, step(1.6, 2.1, t) * (1 - step(4.7, 5, t)))] : undefined },
          to: t > boom ? { ...fall(boom), x: d * min(0.6, t - boom), y: max(0, sin(min(1, (t - boom) / 1) * PI)) * 1.7 } : { pose: t < 1.5 ? { tilt: 0.1 } : t < 3.3 ? { bow: 0.35, nod: 0.3, tilt: 0.15, aL: 0.4, aR: 0.4 } : t < 4.4 ? { bow: -0.12, aL: 1.2, aR: 1.2, eL: 1.2, eR: 1.2, hL: 0.4, hR: 0.4, nod: -0.05 } : { bow: 0.35 - swell * 0.6 + sin(t * 7) * 0.12, roll: sin(t * 4.3) * (0.2 + swell * 0.15), aL: 0.7 + swell, aR: 0.7 + swell, oL: 0.1 + swell, oR: 0.1 + swell, eL: 1.5 - swell, eR: 1.5 - swell, hL: -1, hR: -1, kL: -0.4, kR: -0.4, lL: 0.2, lR: 0.2, nod: 0.2 - swell * 0.6 }, y: swell * 0.35 + (swell > 0 ? abs(sin(t * 22)) * 0.06 : 0), z: 0, mood: t < 1.5 ? "happy" : t < 3.3 ? "shocked" : t < 4.5 ? "scared" : swell > 0 ? "shocked" : sin(t * 5) > 0 ? "disgusted" : "dizzy", snap: 14 },
        };
      }
      case "crack": {
        // Fingers. Neck. And then the part of the evening nobody asked for.
        const pops = [1.9, 2.9, 5.2], spat = 6.6, tall = me.look.tall * SCALE;
        const spots: [number, number][] = [[bx + d * 0.4, tall * 0.8], [bx, tall * 1.05], [X - d * 0.1, 2.3]];
        pops.forEach((h, i) => {
          if (this.first(`k${i}`, t > h)) { fx.shake([0.4, 0.55, 1.5][i]); fx.ring(i === 2 ? bx + d * 0.5 : spots[i][0], i === 2 ? 0.15 : spots[i][1], 0.2, 0xffd23f, [4, 6, 11][i]); if (i < 2) fx.spark(spots[i][0], spots[i][1], 0.4, 0xffffff, 10, 6); }
          const k = (t - h) / (i === 2 ? 1.1 : 0.8);
          if (k > 0 && k < 1) this.show(`crack${i}`, spots[i][0], spots[i][1] + 0.35 + k * 0.4, 0.7, 0, 0, 0, min(1.1, k * 9) * (1 - step(0.75, 1, k)) + 0.01); else this.things[`crack${i}`].visible = false;
        });
        const open = step(5.2, 5.5, t) * (1 - step(7.6, 8.2, t));
        const sx = bx + d * 0.55, L = max(0.01, abs(vx - sx) - 0.8);
        const line = this.things.split;
        line.visible = open > 0.01;
        line.position.set(sx, 0.01, 0.1); line.rotation.set(0, d === 1 ? 0 : PI, 0); line.scale.set(L * step(5.2, 5.4, t), 1, open);
        const gap = step(5.35, 5.6, t) * (1 - step(7.6, 8.2, t));
        if (gap > 0.01) this.show("hole", vx, 0.005, 0.1, 0, 0, 0, gap); else this.things.hole.visible = false;
        if (this.first("open", t > 5.4)) for (let q = 0; q < 12; q += 1) fx.puff(vx + (Math.random() - 0.5) * 2, 0.2, 0.4, 0xc8b0a0, 0.6, 1, [(Math.random() - 0.5) * 3, 1.4, 0], 1.4);
        if (gap > 0.8 && Math.random() < dt * 20) fx.puff(vx + (Math.random() - 0.5) * 1.2, 0.1, 0.2, [0xff7a1e, 0xffc12e][Math.floor(Math.random() * 2)], 0.2, 0.6, [0, 1.6, 0], 0.2);
        if (this.first("spat", t > spat)) { fx.shake(1.1); fx.spark(vx, 0.5, 0.3, 0xff9a2e, 44, 11); fx.ring(vx, 0.15, 0, 0xff7a1e, 7); }
        const drop = max(0, t - 5.5), under = -min(3.4, drop * drop * 9);
        const land = spat + 0.95;
        const jolt = pops.slice(0, 2).some((h) => hit(h, 0.35));
        const toe = step(3.4, 4.2, t) * (1 - step(5.6, 6, t)), curl = step(4.7, 5.18, t) * (1 - step(5.2, 5.3, t));
        return {
          by: { pose: t < 2.1 ? { aL: 1.3, aR: 1.3, eL: 1.35, eR: 1.35, hL: -0.85, hR: -0.85, bow: 0.05 } : t < 3.3 ? { tilt: t < 2.9 ? -0.35 : 0.5, aL: 1.5, eL: 2.1, hL: -0.3, aR: 0.1, roll: t < 2.9 ? -0.05 : 0.1 } : t < 5.9 ? { lR: 1.15 * toe, kR: -0.35 * toe, fR: -0.5 * toe + curl * 1.3, bow: -0.12 * toe, aL: 0.5, aR: 0.5, oL: 0.9 * toe, oR: 0.9 * toe, eL: 0.3, eR: 0.3, nod: 0.25 } : { aL: 2.6, aR: 2.6, oL: 0.35, oR: 0.35, eL: 0.5, eR: 0.5, bow: -0.15, nod: -0.2, roll: sin(t * 2.4) * 0.08 }, mood: curl > 0 ? "fierce" : t > 5.3 ? "happy" : "smug", snap: hit(2.9, 0.2) || hit(5.2, 0.2) ? 40 : 14 },
          to: t > land ? { pose: LYING, x: d * 1.35, mood: "out", snap: 24 } : t > spat ? { pose: { pitch: 0.3 + (t - spat) * 1.2, spin: (t - spat) * 8, aL: 2.4, aR: 2.2, oL: 1, oR: 1, lL: 0.7, lR: -0.3, kL: -0.8, kR: -0.5 }, x: d * 1.35 * step(0, 0.95, t - spat), y: lerp(under, 0, min(1, (t - spat) * 6)) + sin(min(1, (t - spat) / 0.95) * PI) * 1.4, mood: "shocked", snap: 40 }
            : t > 5.5 ? { pose: { aL: 3, aR: 3, oL: 0.2, oR: 0.2, eL: 0.1, eR: 0.1, nod: -0.5 }, y: under, mood: "shocked", snap: 34 }
            : { pose: jolt ? { ...HURT, lift: 0.12 } : t < 1.6 ? { tilt: 0.12 } : t < 3.6 ? { aL: 2, aR: 2, eL: 2.2, eR: 2.2, oL: 0.5, oR: 0.5, hL: -0.1, hR: -0.1, bow: 0.15, nod: 0.15 } : t < 5.2 ? { bow: 0.25, nod: 0.35, aL: 0.8, aR: 0.8, eL: 1.3, eR: 1.3, hL: 0.4, hR: 0.4, tilt: 0.1 } : SCARED, y: t > 5.2 ? abs(sin(t * 40)) * 0.05 : 0, mood: t < 1.6 ? "calm" : t < 3.6 ? "disgusted" : t < 5.2 ? "scared" : "shocked", snap: 22 },
        };
      }
      case "beau": {
        // She does not have to lift a finger. She only has to say his name.
        const blows = [4.75, 5.15, 6.95, 7.2, 7.45, 8.2], end = 8.2, tall = you.look.tall * SCALE;
        const here = step(1.95, 2.75, t), aside = step(1.9, 2.5, t);
        const he = this.beau;
        const px = lerp(bx - d * 6.5, vx - d * 1.02, here) - d * 0.35 * step(8.9, 9.3, t);
        const jab = blows.findIndex((h) => t > h - 0.1 && t < h + 0.14);
        if (he) {
          he.root.visible = t > 1.9;
          const ph = t * 17, wag = sin(t * 15);
          const q: Q = t < 2.7 ? { bow: 0.35, lL: sin(ph) * 1.05, lR: -sin(ph) * 1.05, kL: -0.4 - max(0, cos(ph)) * 1.2, kR: -0.4 - max(0, -cos(ph)) * 1.2, aL: -sin(ph) * 1.1, aR: sin(ph) * 1.1, eL: 1.5, eR: 1.5, lift: abs(cos(ph)) * 0.1 }
            // Right up in their face, both arms going.
            : t < 4.4 ? { bow: 0.28 + wag * 0.04, nod: 0.05, aL: 1 + wag * 0.3, aR: 1 - wag * 0.3, oL: 0.55, oR: 0.55, eL: 1.1 - wag * 0.4, eR: 1.1 + wag * 0.4, lL: 0.35, kL: -0.3, lR: -0.3 }
              : t < 4.65 ? { aR: 1.1, oR: 1.35, eR: 0.35, twist: -0.7 }
                : t < 5.03 ? { aR: 1.55, oR: -0.45, eR: 0.2, twist: 0.65, bow: 0.12, lL: 0.35, lR: -0.35 }
                  : t < 5.45 ? { aR: 1.35, oR: 0.95, eR: 0.15, twist: -0.6, bow: 0.05, lL: 0.35, lR: -0.35 }
                    // One finger.
                    : t < 6.8 ? { aR: 1.4 + wag * 0.1, eR: 0.35 - wag * 0.2, oR: 0.05, aL: 0.25, eL: 1.5, oL: 0.75, hL: -1, bow: 0.24, twist: 0.25, lL: 0.4, kL: -0.35, lR: -0.3 }
                      : t < 7.65 ? JAB(jab % 2 === 0)
                        : t < 8.08 ? { aR: -0.5, eR: 1.6, twist: -0.8, bow: 0.5, lL: 0.7, kL: -1.05, lR: -0.1, kR: -0.9 }
                          : t < 8.7 ? { aR: 2.8, eR: 0.3, twist: 0.8, bow: -0.22, lift: 0.28 * sin(min(1, (t - 8.08) / 0.5) * PI), lL: 0.4, kL: -0.4, lR: -0.4 }
                            : { ...FOLD, bow: -0.08, nod: -0.08, spin: 0.4, split: 0.12 };
          applyPose(he, poseFrom(q), t < 2.7 ? 40 : 28, dt, { mood: t < 8.8 ? "fierce" : "proud", time, talk: (t > 2.7 && t < 4.6) || (t > 5.5 && t < 6.7), face: d as 1 | -1, x: px, y: 0, z: 0.08 });
          if (t > 2 && t < 2.8 && Math.random() < dt * 50) fx.puff(px - d * 0.4, 0.12, 0.1, 0xe8dcc8, 0.3, 0.5, [-d * 1.5, 0.6, 0], 1.2);
        }
        if (this.first("skid", t > 2.7)) { fx.shake(0.7); fx.ring(px, 0.1, 0.1, 0xffffff, 4); for (let i = 0; i < 8; i += 1) fx.puff(px + d * 0.3, 0.12, 0.2, 0xe8dcc8, 0.35, 0.6, [d * (1 + Math.random() * 2), 0.5 + Math.random(), 0.3], 1.3); }
        // Loud enough to feel.
        const loud = (t > 2.8 && t < 4.4) || (t > 5.6 && t < 6.7);
        if (loud && Math.random() < dt * 5) { fx.shake(0.32); fx.ring(px + d * 0.35, SCALE * 1.62, 0.3, 0xff5a2a, 1); }
        blows.forEach((h, i) => { if (this.first(`b${i}`, t > h)) { fx.shake(i === 5 ? 1.3 : 0.45); fx.ring(vx - d * 0.2, tall * 0.85, 0.3, 0xffe14a, i === 5 ? 8 : 3); fx.star(vx, tall * 0.88, 0.3, d * 2, 2, i === 5 ? 1.4 : 0.9); fx.spark(vx - d * 0.2, tall * 0.85, 0.3, 0xffd23f, i === 5 ? 46 : 14, 7); } });
        for (const [i, h, long] of [[0, 4.75, 0.6], [1, 6.95, 0.75], [2, end, 1.1]] as const) {
          const k = (t - h) / long;
          if (k > 0 && k < 1) this.show(`beau${i}`, vx - d * (i === 1 ? 0.7 : 0.1), tall + 0.35 + k * 0.3, 0.5, 0, 0, 0, min(1, k * 8) * (1 - step(0.75, 1, k)) + 0.01); else this.things[`beau${i}`].visible = false;
        }
        const struck = blows.slice(0, 5).findIndex((h) => hit(h, 0.2));
        return {
          by: { pose: t < 1.9 ? { aL: 1.9, aR: 1.9, eL: 2, eR: 2, oL: 0.45, oR: 0.45, hL: -0.25, hR: -0.25, bow: -0.12, nod: -0.15, look: 0.6, spin: 0.3 } : t < 2.8 ? { aR: 1.5, eR: 0.05, bow: 0.05, aL: 0.25, eL: 1.5, oL: 0.75, hL: -1 } : t < end ? { ...FOLD, nod: -0.08, spin: 0.35, tilt: 0.12 } : t < 8.75 ? { aL: 2.5, aR: 2.5, oL: 0.4, oR: 0.4, lift: abs(sin(t * 8)) * 0.18, spin: 0.35 } : { aL: 1.15, aR: 1.15, eL: 2, eR: 2, hL: -0.7, hR: -0.7, tilt: 0.2, spin: 0.5 }, x: -d * 0.55 * aside, z: -0.55 * aside, mood: t < 1.3 ? "shocked" : t < 2.8 ? "fierce" : t < end ? "smug" : "happy", snap: 18 },
          to: t > end ? { ...fall(end), y: max(0, sin(min(1, (t - end) / 0.8) * PI)) * 1.6, x: d * min(1.3, (t - end) * 2.2) } : { pose: struck >= 0 ? { ...HURT, twist: struck % 2 ? 0.8 : -0.8, look: struck % 2 ? 0.5 : -0.5 } : t < 1.3 ? {} : t < 2.3 ? { aL: 1.15, eL: 1.7, nod: 0.25, tilt: 0.15 } : t < 4.75 ? { ...SCARED, bow: -0.3 } : t < 6.95 ? { ...SCARED, bow: -0.25, tilt: sin(t * 9) * 0.1 } : { bow: 0.1, roll: sin(t * 9) * 0.16, aL: 0.4, aR: 0.5 }, x: struck >= 0 ? d * 0.1 : 0, mood: t < 2.3 ? "calm" : t < 4.75 ? "scared" : t < 5.45 ? "shocked" : t < 6.95 ? "scared" : "dizzy", snap: 26 },
        };
      }
      case "pins": {
        // One of them was on the floor. The rest are about to be in you.
        const volleys = [5.5, 5.85, 6.2], end = 7.1, tall = you.look.tall * SCALE, mine = me.look.tall * SCALE;
        const hop = t > 2.75 && t < 4.9;
        const foot = you.bones?.footR.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(vx, 0.1, 0);
        for (let i = 0; i < 24; i += 1) {
          const m = this.things[`pin${i}`], n = i % 3, go = volleys[n];
          // A fan of them, over her shoulders.
          const a = lerp(-0.25, PI + 0.25, i / 23), R = 1.05 + (i % 2) * 0.28;
          const rise = step(4.1 + i * 0.03, 4.6 + i * 0.03, t);
          const home = new THREE.Vector3(bx - d * 0.1 + cos(a) * R, mine * 0.62 + sin(a) * R * 0.95 + sin(t * 3 + i) * 0.04, -0.2);
          const from = new THREE.Vector3(home.x, 0.05, 0.3);
          const target = new THREE.Vector3(vx + sin(i * 2.4) * 0.3 - d * 0.12, tall * (0.2 + ((i * 7) % 24) / 24 * 0.62), 0.12 + cos(i * 1.7) * 0.14);
          if (i === 0 && t < 4.1) {
            // The one that started it.
            m.visible = t > 0.95;
            if (t < 2.75) { m.position.set(vx - d * 0.35, 0.3, 0.25); m.rotation.set(0, 0, PI); } else { m.position.copy(foot).setY(foot.y - 0.05); m.rotation.set(0, 0, PI + 0.3 * d); }
            m.scale.setScalar(t < 2.75 ? 0.9 + max(0, sin(t * 7)) * 0.25 : 0.9);
            continue;
          }
          m.visible = rise > 0.01 && t < end + 0.1;
          if (!m.visible) continue;
          m.scale.setScalar(1.7);
          const k = min(1, max(0, (t - (go - 0.16) + (i % 8) * 0.012) / 0.16));
          m.position.copy(from).lerp(home, rise).lerp(target, k);
          const way = target.clone().sub(home).normalize();
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, -1, 0).lerp(way, step(4.7, 5.2, t)).normalize());
        }
        if (t > 0.95 && t < 2.7 && Math.random() < dt * 10) fx.spark(vx - d * 0.35, 0.35, 0.3, 0xffffff, 1, 1.5, 0.5);
        if (this.first("foot", t > 2.75)) { fx.shake(0.6); fx.ring(vx, 0.2, 0.2, 0xff4fa0, 4); fx.star(vx, 0.4, 0.3, d, 3, 1); }
        volleys.forEach((h, i) => { if (this.first(`v${i}`, t > h)) { fx.shake(0.45); fx.spark(vx - d * 0.2, 1.4, 0.4, [0xff4fa0, 0x2ce0d8, 0xffd23f][i], 18, 6); } });
        // And one for good measure.
        const big = step(6.35, 6.75, t) * (1 - step(8.2, 8.6, t)), slam = step(6.92, end, t);
        if (big > 0.01) this.show("safety", lerp(X - d * 0.2, vx - d * 0.25, slam) + (t > end ? d * min(1.1, (t - end) * 3) : 0), t > end + 0.25 ? 1.05 : lerp(2.9, 1.3, slam), 0.3, 0, t < 6.92 ? t * 9 : 0, t < 6.92 ? 0 : -d * 1.3 * slam, big); else this.things.safety.visible = false;
        if (this.first("slam", t > end)) { fx.shake(1.2); fx.ring(vx, 1.2, 0.2, 0xffc94a, 7); for (const c of [0xff4fa0, 0x2ce0d8, 0xffd23f]) fx.spark(vx, 1.4, 0.3, c, 16, 9); }
        const pinned = t > 5.45;
        const search = sin(t * 3.4) * 0.35;
        return {
          by: { pose: t < 1.4 ? { aL: 1.5, aR: 1.5, oL: 1.1, oR: 1.1, eL: 0.3, eR: 0.3, hL: 0.2, hR: 0.2 } : t < 4.1 ? { bow: 0.6, nod: 0.3, aL: 0.6, aR: 0.6, eL: 1.2, eR: 1.2, twist: search * 0.7, look: search, kL: -0.4, kR: -0.4, lL: 0.3, lR: 0.3 } : t < 5.3 ? { aL: 1.4 + step(4.1, 4.9, t) * 0.7, aR: 1.4 + step(4.1, 4.9, t) * 0.7, oL: 1, oR: 1, eL: 0.35, eR: 0.35, bow: -0.12, nod: 0.05 } : t < 6.4 ? { ...JAB(volleys.filter((h) => t > h - 0.16).length % 2 === 0), bow: 0.2 } : t < 7.05 ? { aR: 2.8, eR: 0.3, aL: 0.4, oL: 0.6, bow: -0.2 } : t < 7.5 ? { aR: 1, eR: 0.1, bow: 0.4, twist: 0.5, lL: 0.5, kL: -0.5, lR: -0.4 } : { aL: 1.9, eL: 2.1, hL: -0.2, aR: 1.9, eR: 2.1, hR: -0.2, nod: 0.08 }, mood: t < 4.1 ? "shocked" : t < 7.4 ? "fierce" : "proud", snap: t > 5.2 && t < 7.5 ? 30 : 14 },
          to: t > end ? { ...fall(end), y: max(0, sin(min(1, (t - end) / 0.6) * PI)) * 1.3, x: d * min(1.2, (t - end) * 3) } : { pose: hop ? { lR: 1.5, kR: -1.9, aR: 1, eR: 1.1, hR: -0.4, aL: 1, eL: 1, hL: -0.5, bow: 0.35, nod: -0.2, roll: sin(t * 8) * 0.14 } : t < 1.4 ? { aL: 1.4, aR: 1.4, oL: 0.6, oR: 0.6, eL: 1.2, eR: 1.2 } : t < 2.75 ? { bow: 0.55, nod: 0.4, look: -search, twist: -search * 0.6, aL: 0.5, aR: 0.5, eL: 0.8, eR: 0.8, lR: 0.4 * step(2.4, 2.6, t), kR: -0.6 * step(2.4, 2.6, t) } : pinned ? { oL: 1.5, oR: 1.5, eL: 0.05, eR: 0.05, bow: -0.25, nod: -0.35, split: 0.35, roll: sin(t * 40) * 0.04 } : SCARED, y: hop ? abs(sin(t * 8)) * 0.35 : pinned ? 0.35 * step(5.45, 5.8, t) : 0, mood: t < 1.4 ? "shocked" : t < 2.75 ? "calm" : hop ? "hurt" : pinned ? "hurt" : "scared", snap: 20 },
        };
      }
      case "basim": {
        // The tower comes out from behind him, and then it comes out one at a time.
        const land = [3.7, 4.15, 4.6, 5.05, 5.5], last = 6.75, air = 0.2;
        const tall = you.look.tall * SCALE;
        const out = step(1.05, 1.5, t);
        const thrown = land.filter((h) => t > h - air).length;
        const next = [...land, last].find((h) => t < h + 0.12) ?? 99;
        // From -1 (arm back) to 0 (let go) and on through.
        const arm = (next - air - t) / 0.2;
        const target = (i: number) => new THREE.Vector3(vx - d * 0.12, tall * [0.82, 0.62, 0.86, 0.5, 0.8][i], 0.15);
        const high = this.mouth(you).setY(this.mouth(you).y + 0.12);
        this.late = () => {
          const base = this.palm(me, "handL", this.a).clone();
          base.y += 0.05;
          for (let i = 0; i < 5; i += 1) {
            const m = this.things[`dish${i}`], go = land[i] - air, n = 4 - i;
            if (t < go) {
              // The top one is always the next to go. The whole pile leans.
              const lean = n * 0.012;
              m.visible = out > 0.02;
              m.scale.setScalar(max(0.01, 1.15 * out));
              m.position.set(base.x + sin(t * 5 + n * 0.5) * lean, base.y + n * 0.075 * out, base.z + cos(t * 4 + n * 0.6) * lean);
              // Tipped towards whoever is watching, so that nobody misses what is on them.
              m.rotation.set(0.42 + sin(t * 6 + n) * 0.06, i * 1.3, cos(t * 5 + n) * 0.06);
              if (t > go - 0.24) m.position.lerp(this.palm(me, "handR", this.b), step(go - 0.24, go - 0.12, t));
              this.tossed[i] = m.position.clone();
            } else if (t < land[i]) {
              const k = (t - go) / air;
              m.visible = true;
              m.position.copy(this.tossed[i] ?? base).lerp(target(i), k);
              m.position.y += sin(k * PI) * 0.12;
              m.rotation.set(1.1, t * 30, -d * 0.3);
            } else m.visible = false;
          }
          const pan = this.things.pan, go = last - 0.32;
          const has = step(5.8, 6.05, t);
          pan.visible = has > 0.02;
          pan.scale.setScalar(max(0.01, has));
          if (t < go) {
            this.palm(me, "handR", pan.position);
            pan.rotation.set(0, d === 1 ? PI : 0, d * (0.5 + step(5.95, 6.3, t) * 0.9));
            pan.position.x += d * 0.32; pan.position.y += 0.22;
            this.from.copy(pan.position);
          } else if (t < last) { const k = (t - go) / (last - go); pan.position.copy(this.from).lerp(high, k); pan.position.y += sin(k * PI) * 0.35; pan.rotation.set(0, 0, -d * t * 26); }
          else { const k = min(1, (t - last) / 0.55); pan.position.set(high.x + d * -0.7 * k, lerp(high.y, 0.06, k * k) + sin(k * PI) * 0.5, 0.2 + k * 0.5); pan.rotation.set(k < 1 ? t * 14 : 0, k < 1 ? t * 9 : 1.2, 0); }
        };
        // It can be smelled from here.
        if (t > 1.2 && t < 5.4 && Math.random() < dt * 13) fx.puff(bx + d * 0.4 + (Math.random() - 0.5) * 0.4, 1.7 + Math.random() * 0.5, 0.35, [0x86cc2c, 0x5cc22e][Math.floor(Math.random() * 2)], 0.1, 1, [d * 0.4, 0.7, 0], 0.5);
        land.forEach((h, i) => {
          if (!this.first(`d${i}`, t > h)) return;
          const q = target(i);
          fx.shake(0.45); fx.spark(q.x, q.y, 0.4, 0xffffff, 22, 7); fx.spark(q.x, q.y, 0.4, [0xc77a22, 0xd8481e, 0x8a9a2e, 0xe0b040, 0x7fae5a][i], 14, 5);
          for (let n = 0; n < 4; n += 1) fx.puff(q.x, q.y, 0.4, [0x9a5a1c, 0x7a2a12, 0x5a6a1e, 0x6a4020, 0x4a3018][i], 0.13, 0.7, [(Math.random() - 0.5) * 3, Math.random() * 2, 0.4], 0.4);
        });
        if (this.first("bong", t > last)) { fx.shake(1.2); fx.ring(high.x, high.y, 0.3, 0xffd23f, 6); fx.spark(high.x, high.y, 0.4, 0xffc94a, 34, 9); for (const v of [-1.6, 0, 1.6]) fx.star(high.x, high.y + 0.2, 0.4, v, 3, 1); }
        const struck = land.some((h) => hit(h, 0.24));
        const wind = arm > 0 && arm < 1.3, let_ = arm <= 0;
        const throwing = t > 3.2 && t < last + 0.1;
        const carry = t > 1.05 && t < land[4] - air ? 1 : 0;
        return {
          by: {
            pose: t < 1.05 ? { aL: 0.5, aR: -0.5, eR: 1.1, hR: -0.6, eL: 0.6, bow: 0.1 }
              : !throwing ? (t < 3.2 ? { aL: 1.2, eL: 0.9, oL: 0.1, aR: -0.35, oR: 0.6, eR: 1, hR: -0.5, bow: -0.06, spin: 0.2 } : { aL: 0.75, aR: 0.75, oL: 0.35, oR: 0.35, eL: 1.2, eR: 1.2, hL: 0.35, hR: 0.35, spin: 0.35 })
              : let_ ? { aL: 1.15, eL: 0.9, aR: 1.45, eR: 0.1, oR: -0.1, twist: 0.65, bow: 0.25, lL: 0.5, kL: -0.45, lR: -0.4, kR: -0.2 }
              : { aL: 1.2, eL: 0.9, aR: wind ? 2.6 : 1.7, eR: wind ? 1.5 : 1.2, oR: 0.2, twist: wind ? -0.55 : -0.2, bow: wind ? -0.1 : 0, lL: 0.35, kL: -0.4, lR: -0.25, kR: -0.3 },
            mood: t < 1.05 ? "calm" : t < 3.2 ? "proud" : throwing ? "fierce" : "happy", snap: throwing ? 34 : 14,
            reach: carry ? [this.bring(me, "handL", new THREE.Vector3(bx + d * 0.42, me.look.tall * SCALE * 0.6, 0.36), step(1.05, 1.4, t) * (1 - step(land[4] - 0.4, land[4] - air, t)))] : undefined,
          },
          to: t > last ? { ...fall(last), x: d * min(1.1, (t - last) * 3) } : { pose: struck ? { ...HURT, roll: sin(thrown * 2) * 0.3 } : t < 2.4 ? { tilt: 0.2, nod: -0.05, aL: 0.5, aR: 0.5, oL: 0.4, oR: 0.4, eL: 1.2, eR: 1.2, hL: 0.4, hR: 0.4 } : t < 3.4 ? { bow: -0.2, aR: 1.75, eR: 2.25, hR: -0.35, aL: 1.4, eL: 0.4, oL: 0.2 } : thrown > 0 ? { bow: 0.25, aL: 1.7, aR: 1.7, eL: 1.9, eR: 1.9, hL: -0.3, hR: -0.3, lL: 0.3, kL: -0.5, lR: -0.2, kR: -0.5 } : SCARED, x: d * thrown * 0.04, mood: struck ? "hurt" : t < 2.4 ? "calm" : t < 3.4 ? "disgusted" : "scared", snap: struck ? 40 : 18 },
        };
      }
      case "smoke": {
        // Everybody waits while he lights it. That is the trick.
        const go = 3.72, land = 3.95, over = 6.9;
        const lips = this.mouth(me).clone(), eye = this.mouth(you).clone();
        eye.y += 0.1; eye.z += 0.05;
        const lit = t > 1.45, drag = step(2.05, 2.35, t) * (1 - step(3.05, 3.3, t));
        const blow = t > 5.3 && t < 7;
        const near = step(4.6, 5.2, t) * (1 - step(7.1, 7.6, t));
        this.late = () => {
          const m = this.things.cig, l = this.things.lighter;
          const mouth = this.mouth(me, this.a);
          l.visible = t > 0.95 && t < 1.75;
          if (l.visible) { this.palm(me, "handL", l.position); l.rotation.set(0, 0, 0); l.scale.setScalar(1.3); l.position.y += 0.05; }
          m.visible = t > 0.3 && t < land + 1.1;
          m.scale.setScalar(1.25);
          if (t < 2.95) {
            // Between his lips, ember first.
            m.position.copy(mouth).add(this.b.set(d * 0.1, -0.005, 0.045));
            m.rotation.set(0.35, 0, -d * 1.45);
            this.from.copy(m.position);
          } else if (t < go) { this.palm(me, "handR", this.b); m.position.copy(this.from).lerp(this.b.add(new THREE.Vector3(d * 0.06, 0.05, 0.02)), step(2.95, 3.1, t)); m.rotation.set(0, 0, -d * 1.2); this.tossed[0] = m.position.clone(); }
          else if (t < land) { const k = (t - go) / (land - go); m.position.copy(this.tossed[0] ?? this.from).lerp(eye, k); m.position.y += sin(k * PI) * 0.16; m.rotation.set(0, 0, t * 44); }
          else { const k = min(1, (t - land) / 0.6); m.position.set(eye.x - d * 0.55 * k, lerp(eye.y, 0.03, k * k) + sin(k * PI) * 0.3, 0.25 + k * 0.4); m.rotation.set(0, 0, k < 1 ? t * 20 : PI / 2); }
          // The end of it.
          if (t < go && lit && Math.random() < dt * 14) fx.puff(m.position.x + d * 0.09, m.position.y + 0.03, m.position.z, 0xc8ccd8, 0.03, 0.9, [0, 0.55, 0], 0.12);
          if (drag > 0.5 && Math.random() < dt * 30) fx.spark(m.position.x + d * 0.09, m.position.y, m.position.z, 0xff6a1a, 1, 0.8, 0.35);
          if (t > go && t < land) fx.spark(m.position.x, m.position.y, m.position.z, 0xff8a2a, 2, 1.4, 0.5);
        };
        if (this.first("eye", t > land)) { fx.shake(0.9); fx.spark(eye.x, eye.y, 0.4, 0xff7a1e, 36, 7); fx.spark(eye.x, eye.y, 0.4, 0xffe08a, 16, 9); fx.ring(eye.x, eye.y, 0.3, 0xff7a1e, 3.4); }
        // It still hurts.
        if (t > land && t < 5.2 && Math.random() < dt * 16) fx.puff(eye.x, eye.y, 0.35, 0x8a8a96, 0.05, 0.7, [0, 0.9, 0], 0.25);
        if (blow) {
          const from = lips.clone().add(new THREE.Vector3(d * 0.12, 0, 0.05));
          for (let i = 0; i < Math.max(1, Math.round(dt * 95)); i += 1) { const v = 2.6 + Math.random() * 1.6; fx.puff(from.x, from.y + (Math.random() - 0.5) * 0.05, from.z, [0xd8dce8, 0xb8becc, 0xeef0f6][Math.floor(Math.random() * 3)], 0.07, 0.75 + Math.random() * 0.4, [d * v, (Math.random() - 0.45) * 0.7, (Math.random() - 0.5) * 0.5], 0.75); }
        }
        if (t > 5.7 && t < 8 && Math.random() < dt * 22) fx.puff(vx + (Math.random() - 0.5) * 1.1, 1.5 + Math.random() * 0.9, 0.35, [0xd8dce8, 0xb8becc][Math.floor(Math.random() * 2)], 0.28, 1.1, [d * 0.3, 0.3, 0], 0.7);
        [5.8, 6.3].forEach((h, i) => { if (this.first(`cough${i}`, t > h)) fx.shake(0.35); });
        if (this.first("over", t > over)) { fx.shake(1); fx.ring(vx, 0.15, 0, 0xd8dce8, 7); }
        const hack = abs(sin(t * 9));
        return {
          by: {
            pose: t < 1.9 ? { aL: 1.35, eL: 2.05, hL: -0.35, aR: 1.2, eR: 1.9, hR: -0.5, nod: 0.22, spin: 0.25 }
              : t < 3 ? { aL: 0.1, eL: 0.4, aR: 1.35, eR: 2.1, hR: -0.3, nod: -0.12 - drag * 0.1, bow: -0.08, spin: 0.3 }
              : t < go - 0.12 ? { aR: 1.35, eR: 1.6, twist: -0.3, aL: 0.1, eL: 0.4, spin: 0.1 }
              : t < 4.3 ? { aR: 1.6, eR: 0.15, oR: -0.05, twist: 0.45, bow: 0.12, lL: 0.35, kL: -0.3, lR: -0.3 }
              : t < 5.25 ? { bow: -0.22, nod: -0.2, aL: -0.2, aR: -0.2, oL: 0.35, oR: 0.35, eL: 0.5, eR: 0.5 }
              : t < 7.1 ? { bow: 0.34, nod: -0.22, aL: -0.35, aR: -0.35, oL: 0.3, oR: 0.3, eL: 0.6, eR: 0.6, lL: 0.35, kL: -0.4, lR: -0.3 }
              : { aL: 0.75, aR: 0.75, oL: 0.35, oR: 0.35, eL: 1.2, eR: 1.2, hL: 0.35, hR: 0.35, spin: 0.35 },
            x: d * 0.45 * near, mood: t < 3 ? "calm" : t < 4.3 ? "smug" : t < 7.1 ? "proud" : "sad", snap: t > go - 0.15 && t < 4.3 ? 36 : 14,
            reach: t > 0.9 && t < 1.9 ? [this.bring(me, "handL", new THREE.Vector3(lips.x + d * 0.24, lips.y - 0.13, lips.z + 0.04), step(0.9, 1.15, t) * (1 - step(1.65, 1.9, t)))]
              : t > 2 && t < 3.3 ? [this.bring(me, "handR", new THREE.Vector3(lips.x + d * 0.12, lips.y - 0.06, lips.z + 0.06), step(2, 2.3, t) * (1 - step(3.05, 3.3, t)))] : undefined,
          },
          to: t > over ? { ...fall(over), x: d * min(0.9, (t - over) * 2.4) } : {
            pose: t < land ? { tilt: 0.16, aL: 0.95, aR: 0.95, eL: 1.75, eR: 1.75, hL: -1.15, hR: -1.15, lR: 0.1 + max(0, sin(t * 7)) * 0.12 }
              : t < land + 0.25 ? HURT
              : t < 5.7 ? { bow: 0.35 + sin(t * 10) * 0.1, nod: 0.25, aL: 1.9, aR: 1.9, eL: 2.25, eR: 2.25, hL: -0.35, hR: -0.35, roll: sin(t * 7) * 0.16, lL: 0.4, kL: -0.7, lR: -0.1, kR: -0.6 }
              : { bow: 0.45 + hack * 0.3, nod: 0.2 + hack * 0.15, aR: 1.65, eR: 2.3, hR: -0.35, aL: 1.4 + sin(t * 16) * 0.3, eL: 1 + cos(t * 16) * 0.4, oL: 0.3, lL: 0.4, kL: -0.8, lR: -0.1, kR: -0.7 },
            x: t > 5.7 ? d * min(0.3, (t - 5.7) * 0.25) : 0, mood: t < land ? "calm" : t < 5.7 ? "hurt" : "disgusted", snap: 20 },
        };
      }
      case "aasiya": {
        const out = step(0.9, 1.5, t);
        const tight = step(1.5, 2.2, t);
        const gone = t > 5.2;
        const yank = [2.2, 2.8, 3.4, 4].some((h) => hit(h, 0.2));
        hand(me, "handR", this.a);
        if (!gone && out > 0.02 && me.bones && you.bones) {
          const neck = you.bones.neck.getWorldPosition(this.b).clone();
          neck.y += 0.1;
          const from = me.bones.neck.getWorldPosition(new THREE.Vector3());
          from.z += 0.14; from.y += 0.05;
          const pts = [from, from.clone().lerp(this.a, 0.5).add(new THREE.Vector3(0, -0.14, 0.12)), this.a.clone()];
          const to = this.a.clone().lerp(neck, out);
          const sag = (1 - tight) * 0.35 + (yank ? 0 : 0.06);
          for (const k of [0.33, 0.66]) pts.push(this.a.clone().lerp(to, k).add(new THREE.Vector3(0, -sag + sin(t * 9 + k * 6) * 0.05 * (1 - tight), 0.1)));
          if (tight > 0.02) for (let i = 0; i <= 18 * tight; i += 1) { const a = (i / 8) * PI * 2 + (d === 1 ? PI : 0); pts.push(new THREE.Vector3(neck.x + cos(a) * 0.23, neck.y - 0.06 + i * 0.008, neck.z + sin(a) * 0.23)); }
          else pts.push(to);
          this.scarf.geometry.dispose();
          this.scarf.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.062, 7, false);
          this.scarf.visible = true;
        } else this.scarf.visible = false;
        if (yank && Math.random() < 0.4) fx.spark(vx, 2, 0.3, 0x5ad0e6, 2, 3);
        if (this.first("throw", t > 4.9)) { fx.shake(1); fx.spark(vx, 1.6, 0.3, 0x5ad0e6, 40, 9); fx.ring(vx, 0.15, 0, 0x5ad0e6, 8); }
        const weak = step(2.2, 4.4, t);
        return {
          by: { pose: t < 0.9 ? { aR: 1.9, eR: 2.1, hR: -0.2, nod: 0.1, bow: 0.05 } : t < 1.5 ? { aR: 1.7, eR: 0.1, twist: 0.6, bow: 0.15, lL: 0.4, lR: -0.4 } : t < 4.6 ? { aR: 1.2, eR: yank ? 1.9 : 1.2, aL: 1.2, eL: yank ? 1.8 : 1.1, hL: -0.4, bow: yank ? -0.35 : -0.12, lL: 0.55, kL: -0.4, lR: -0.45, kR: -0.5, twist: yank ? -0.4 : 0 } : t < 5.2 ? { aR: 2.7, eR: 0.4, aL: 2.5, eL: 0.4, twist: -0.8, bow: 0.3 } : { aL: 1.9, eL: 2.1, hL: -0.2, aR: 1.9, eR: 2.1, hR: -0.2, nod: 0.08 }, mood: t < 4.9 ? "fierce" : "proud", snap: 24 },
          to: t > 4.9 ? { ...fall(4.9), x: -d * min(1.6, (t - 4.9) * 4), y: max(0, sin(min(1, (t - 4.9) / 0.55) * PI)) * 1.7 } : { pose: tight < 0.3 ? SCARED : { bow: -0.2 + weak * 0.4, nod: -0.4, aL: 2, aR: 2, eL: 2.2, eR: 2.2, hL: -0.3, hR: -0.3, lL: 0.3 + weak * 0.9, kL: -0.4 - weak * 1.5, lR: -0.2 + weak * 0.6, kR: -0.4 - weak * 1.5, roll: sin(t * 14) * 0.1 }, x: yank ? -d * 0.18 : 0, mood: weak > 0.8 ? "dizzy" : "shocked", snap: 20 },
        };
      }
    }
    return { by: { pose: {} }, to: { pose: SCARED } };
  }

  private draw(n: number) {
    if (n === this.slideN) return;
    this.slideN = n;
    const g = this.slideG;
    g.fillStyle = "#fbf7ee"; g.fillRect(0, 0, 1024, 576);
    g.fillStyle = "#15264d"; g.fillRect(0, 0, 1024, 92);
    g.fillStyle = "#fff"; g.font = "bold 40px Georgia, serif"; g.textAlign = "left"; g.textBaseline = "middle";
    const [title, ...lines] = [
["Please sit down", "Intercultural competence", "development, academic relations", "and international higher education", "(a short introduction, 212 slides)"],
      ["1. Intercultural competence", "• What is competence?", "• What is culture?", "• What is what?", "• It develops. Slowly."],
      ["2. Academic relations", "• Universities as diplomats", "• Partnerships, exchanges, MoUs", "• So many MoUs", "• Why are you yawning?"],
      ["3. International higher ed", "• Living abroad ≠ learning abroad", "• Reflection! Reflection! Reflection!", "• Slide 163 of 212", "• Are you still with us?"],
      ["Any questions?", "• This will be on the exam", "• All 212 slides of it"],
    ][n];
    g.fillText(title, 36, 48);
    g.fillStyle = "#0a0614"; g.font = "bold 44px Georgia, serif";
    lines.forEach((l, i) => g.fillText(l, 48, 160 + i * 70));
    // A chart, because there is always a chart.
    if (n > 0) [0.35, 0.6, 0.45, 0.8].forEach((h, i) => { g.fillStyle = ["#ff5d5d", "#2ca6a4", "#ffb52e", "#7a5aa6"][i]; g.fillRect(790 + i * 48, 530 - h * 150, 38, h * 150); });
    this.slideT.needsUpdate = true;
  }

  /** Anybody who has to be sent for. */
  get ready() {
    return Promise.all([...this.boys, ...(this.pair ? [this.pair.twin, this.pair.both] : []), ...(this.friend ? [this.friend] : []), ...(this.beau ? [this.beau] : [])].map((r) => r.ready));
  }

  dispose() {
    this.junk.forEach((j) => j.dispose());
  }
}

export const tallOf = (l: Look) => l.tall * SCALE;
