import * as THREE from "three";
import { castOf, SCALE, type Look } from "@/lib/play/race/cast";
import type { Mood } from "@/lib/play/race/moods";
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
/** Half a plate, and how far round towards themselves people hold it. */
const PLATE = 0.3;
const GRIP = 0.4;
type Hand = "handL" | "handR";
/** How much bigger two of him are. */
const GIANT = 1.5;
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
  private slashes: THREE.Mesh[] = [];
  private rain: THREE.Mesh[] = [];
  private late: (() => void) | null = null;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  /** Where it left the hand. */
  private from = new THREE.Vector3();

  constructor(scene: THREE.Scene, private paint: THREE.Material, looks: string[], private fx: Fx) {
    scene.add(this.group);
    const has = (id: string) => looks.includes(id);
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
    if (this.lulu) this.lulu.root.visible = false;
    if (this.pair) this.pair.twin.root.visible = this.pair.both.root.visible = false;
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
    const r = p?.both.root.visible ? p.both : double && p?.twin.root.visible ? p.twin : null;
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

  private wrists = new Map<string, THREE.Vector3>();
  private dt = 0;
  /** One frame of whichever scene is on. */
  play(s: Special, me: Rig, you: Rig, time: number, dt: number): { by: Act; to: Act } {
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
          // Head first, then all the way down.
          const parts = ["head", "chest", "armL", "armR", "spine", "hips", "foreR", "legL", "legR", "shinL", "shinR"] as const;
          this.flames.forEach((f, i) => {
            const n = i % parts.length;
            const b = you.bones?.[parts[n]];
            const k = step(5.95 + n * 0.05, 6.35 + n * 0.05, t) * (down ? 0.6 * (1 - step(8.4, 9.3, t)) : 1);
            // Each one licks up, thins out and starts again from the bottom.
            const life = (time * (1.5 + (i % 5) * 0.17) + i * 0.37) % 1;
            f.visible = Boolean(b) && k > 0.02;
            if (!b || !f.visible) return;
            b.getWorldPosition(f.position);
            const a = i * 2.4 + Math.floor(time * 1.5 + i * 0.37) * 1.9;
            f.position.x += cos(a) * 0.13; f.position.z += 0.1 + sin(a) * 0.12;
            f.position.y += (n === 0 ? 0.14 : -0.12) + life * 0.32;
            const wide = k * (n === 0 ? 0.62 : n < 6 ? 0.6 : 0.46);
            f.scale.set(wide * (i % 2 ? -1 : 1), k * (0.75 + life * 0.75), 1);
            f.material.opacity = sin(min(1, life * 1.15 + 0.1) * PI) ** 0.7;
            f.material.rotation = sin(time * 9 + i * 1.7) * 0.2 - (lit && !down ? cos((t - 5.75) * 5) * 0.22 * d : 0);
          });
        };

        const run = (t - 5.75) * 15;
        const step_ = abs(sin((t - 2.7) * 8)) * (walk > 0.02 && walk < 0.93 ? 1 : 0);
        const carry: Q = { aL: 0.75, eL: 1.2, aR: 0.75, eR: 1.2, oL: 0.12, oR: 0.12 };
        const plateL = this.rim(d, "handL"), plateR = this.rim(d, "handR");
        const takeL = this.rim(-d, "handL"), takeR = this.rim(-d, "handR");
        return {
          by: {
            pose: t < 4.15 ? { ...carry, bow: 0.06 + ladling * 0.2, nod: ladling * 0.15, ...(step_ ? { lL: 0.4 * sin((t - 2.7) * 8), kL: -0.35, lR: -0.4 * sin((t - 2.7) * 8), kR: -0.35 } : {}) } : t < 5.75 ? { aL: 0.5, aR: 0.5, eL: 1.9, eR: 1.9, hL: -0.7, hR: -0.7, tilt: 0.12, bow: -0.04 } : { ...FOLD, bow: -0.08, tilt: 0.1 },
            x: d * walk, snap: 16, mood: t < 5.75 ? "happy" : t < 6.8 ? "shocked" : "smug",
            reach: letGo > 0.01 ? [
              this.bring(me, "handL", want.clone().add(plateL), letGo * step(0, 0.3, t)),
              t < 2.55 ? this.bring(me, "handR", spoonAt, ladling) : this.bring(me, "handR", want.clone().add(plateR), step(2.5, 2.8, t) * letGo),
            ] : undefined,
          },
          to: down ? { ...fall(8.1), x: d * (flee + 0.3 + min(0.7, (t - 8.1) * 2)) } : {
            pose: lit ? { lL: sin(run) * 0.75 + 0.35, lR: -sin(run) * 0.75 + 0.35, kL: -0.7 - max(0, -sin(run)) * 0.9, kR: -0.7 - max(0, sin(run)) * 0.9, aL: 0.9, eL: 1.1, aR: 2.5 + sin(run * 1.1) * 0.45, oR: 0.45, eR: 0.5, bow: -0.12, nod: -0.35, tilt: sin(run * 0.5) * 0.25, twist: sin(run) * 0.25, lift: abs(sin(run)) * 0.12 } : t < 3.3 ? { tilt: t > 1 ? 0.12 : 0, nod: t > 1 && t < 2.6 ? 0.08 : 0 } : { ...carry, bow: 0.05 + lift * 0.05, nod: 0.1 - lift * 0.05 },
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
    return Promise.all([...this.boys, ...(this.pair ? [this.pair.twin, this.pair.both] : [])].map((r) => r.ready));
  }

  dispose() {
    this.junk.forEach((j) => j.dispose());
  }
}

export const tallOf = (l: Look) => l.tall * SCALE;
