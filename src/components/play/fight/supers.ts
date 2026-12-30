import * as THREE from "three";
import { SCALE, type Look } from "@/lib/play/race/cast";
import type { Mood } from "@/lib/play/race/moods";
import { Shape } from "../race/models";
import { buildRig, type Rig } from "../race/people";
import type { Special } from "./engine";
import { sway } from "../race/moves";
import { applyPose, LYING, poseFrom, type Q, type Show } from "./poses";

/*
 * The ten specials, as theatre: for any second of the scene, where both of
 * them are, what they are doing, and which props are out.
 */

/** `pose` is LYING once they are down: physics does the falling. */
export type Act = { pose: Q; real?: Show["real"]; x?: number; y?: number; snap?: number; mood?: Mood };
export type Fx = {
  puff: (x: number, y: number, z: number, c: number, s: number, life: number, v?: [number, number, number], grow?: number) => void;
  spark: (x: number, y: number, z: number, c: number, n: number, speed?: number) => void;
  star: (x: number, y: number, z: number, vx: number, vy: number, s?: number) => void;
  ring: (x: number, y: number, z: number, c: number, size: number) => void;
  shake: (k: number) => void;
};

const ASKER: Look = { id: "asker", rests: "fierce", name: "Asker", line: "", tall: 1.88 };
const RAINBOW = [0xff2d55, 0xff8a1e, 0xffe02e, 0x3ddc5b, 0x2da8ff, 0x7a4dff, 0xff5ad1];
const { sin, cos, abs, min, max, PI } = Math;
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

export class Supers {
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
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();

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
      make("camera", new Shape().box(0.44, 0.3, 0.2, 0, 0, 0, 0x17171c, { r: 0.04 }).cyl(0.11, 0.12, 0.2, 0, 0, 0.18, 0x26262e, { rx: PI / 2 }).cyl(0.085, 0.085, 0.02, 0, 0, 0.285, 0x4ab8ff, { rx: PI / 2, glow: 0.8 }).box(0.16, 0.09, 0.14, 0, 0.19, 0, 0x17171c).ball(0.025, 0.16, 0.1, 0.11, 0xff2a2a, { glow: 4 }).cyl(0.03, 0.03, 0.34, 0, -0.3, 0, 0x3a3a44));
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
      const s = new Shape().ring(1.7, 0.13, 0, 0, 0, 0xffc94a, { glow: 0.5, seg: 48 }).cyl(1.66, 1.66, 0.04, 0, 0, -0.06, 0x2a1238, { rx: PI / 2, seg: 48 });
      for (let i = 0; i < 12; i += 1) s.box(i % 3 ? 0.05 : 0.11, i % 3 ? 0.18 : 0.32, 0.05, sin((i / 6) * PI) * 1.42, cos((i / 6) * PI) * 1.42, 0, 0xfff1c0, { rz: (-i / 6) * PI, r: 0, glow: 1.3 });
      const face = make("clock", s);
      face.castShadow = false;
      const hand = (n: string, l: number, w: number, c: number) => {
        const h = new THREE.Mesh(new Shape().box(w, l, 0.05, 0, l / 2 - 0.1, 0.05, c, { r: 0, glow: 1.8 }).done(), this.paint);
        this.junk.push(h.geometry);
        this.things[n] = h;
        face.add(h);
      };
      hand("hour", 0.85, 0.12, 0xfff1c0);
      hand("minute", 1.32, 0.07, 0xff4a3d);
    }
    if (has("lilichka")) {
      const s = new THREE.Shape();
      for (let i = 0; i < 10; i += 1) { const r = i % 2 ? 0.45 : 1; const a = (i / 10) * PI * 2 + PI / 2; if (i) s.lineTo(cos(a) * r, sin(a) * r); else s.moveTo(cos(a) * r, sin(a) * r); }
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
      g.translate(0, 0, -0.11);
      make("star", new Shape().add(g, 0, 0, 0, 0xffd45a, { glow: 0.8 }));
      for (const n of ["s0", "s1", "s2", "s3"]) { const m = (this.things.star as THREE.Mesh).clone(); m.scale.setScalar(0.24); this.things[n] = m; this.group.add(m); }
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
    for (const [k, m] of Object.entries(this.things)) if (k !== "hour" && k !== "minute") m.visible = false;
    for (const m of [...this.guns, ...this.tracers, ...this.beams]) m.visible = false;
    for (const r of this.boys) r.root.visible = false;
    if (this.scarf) this.scarf.visible = false;
  }

  /** One frame of whichever scene is on. */
  play(s: Special, me: Rig, you: Rig, time: number, dt: number): { by: Act; to: Act } {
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

    switch (s.look) {
      case "jakho": {
        const up = step(1.2, 2, t) * (1 - step(3.75, 3.95, t));
        if (Math.random() < dt * 40 && t > 0.9) fx.puff(vx + (Math.random() - 0.5) * 1.4, up * 1.2 + Math.random() * 2, 0.4, [0x9a3dff, 0xc77dff, 0x5a1aff][Math.floor(Math.random() * 3)], 0.8, 0.8, [0, 1.6, 0], 1);
        for (const h of [1.1, 1.9, 2.5, 3.1]) if (this.first(`r${h}`, t > h)) { fx.ring(bx, 1.4, 0, 0x9a4dff, 7); fx.shake(0.25); }
        if (this.first("slam", t > 3.9)) { fx.ring(vx, 0.15, 0, 0xc77dff, 9); fx.shake(0.9); fx.spark(vx, 0.4, 0, 0xb070ff, 40, 8); }
        return {
          by: { pose: t < 1 ? { ...FOLD, nod: 0.2 } : t < 3.7 ? { aL: 0.4, aR: 2.1, oL: 0.9, oR: 0.3, eL: 0.4, eR: 0.5, bow: -0.12, nod: -0.05, fL: -0.5, fR: -0.5 } : { aL: 0.4, aR: 0.6, eR: 0.1, bow: 0.4, lL: 0.4, kL: -0.5, lR: -0.4 }, y: 0.35 * step(0.9, 1.5, t) * (1 - step(3.6, 3.9, t)), mood: "proud" },
          to: t > 3.9 ? { ...fall(3.9), x: 0 } : { pose: up > 0.05 ? { bow: -0.25, nod: -0.4, aL: 0.5, aR: 0.4, oL: 1.1, oR: 1.1, eL: 0.4 + abs(sin(t * 21)) * 0.3, eR: 0.5, lL: 0.3 + sin(t * 9) * 0.2, lR: 0.1 - sin(t * 9) * 0.2, kL: -0.7, kR: -0.8, fL: -0.6, fR: -0.6, roll: sin(t * 17) * 0.1 } : SCARED, y: up * (1.25 + sin(t * 5) * 0.08), mood: "scared", snap: 20 },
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
      case "saddy": {
        const sat = step(0.9, 1.35, t);
        const slide = t < 2 ? 0 : t < 3.4 ? 1 : t < 4.6 ? 2 : t < 6 ? 3 : t < 7.2 ? 4 : 5;
        if (t < 10.3) { this.show("chair", vx + d * 0.12, t < 0.9 ? 6 * (1 - step(0.2, 0.75, t)) : 0, 0, 0, d === 1 ? 0 : PI); this.show("screen", X - d * 0.2, lerp(7, 2.5, step(0.5, 1.2, t)), -2.4); this.draw(slide); }
        else { this.things.chair.visible = false; this.things.screen.visible = false; }
        if (this.first("sit", t > 0.75)) fx.shake(0.3);
        const asleep = t > 5.2 && t < 8.6;
        ["zed", "zed2", "zed3"].forEach((n, i) => {
          const m = this.things[n];
          const k = ((t * 0.55 + i / 3) % 1);
          m.visible = asleep;
          if (asleep) this.show(n, vx + d * (0.2 + k * 0.6), 1.9 + k * 1.2, 0.3, 0, 0, sin(t * 2 + i) * 0.3, 0.4 + k * 0.7);
        });
        const smack = hit(8.55, 0.3) || hit(9.75, 0.45);
        hand(me, "handR", this.a);
        const big = t > 9;
        this.show("book", this.a.x, this.a.y - 0.05, this.a.z + 0.1, 0.3, d * 0.6, 0.2, big ? 1 + step(9.1, 9.6, t) * 0.9 : 1);
        if (this.first("b1", t > 8.6)) { fx.spark(vx, 1.6, 0.4, 0xfff3d8, 14, 5); fx.shake(0.4); }
        if (this.first("b2", t > 9.8)) { fx.spark(vx, 1.4, 0.4, 0xffd45a, 40, 9); fx.shake(1.1); fx.ring(vx, 0.15, 0, 0xffd45a, 9); }
        const near = step(7.9, 8.4, t);
        const sitting: Q = { lL: 1.5, lR: 1.5, kL: -1.5, kR: -1.5, aL: 0.6, aR: 0.6, eL: 0.6, eR: 0.6, bow: 0.05 };
        const nodding = step(3.8, 5.4, t);
        return {
          by: { real: t > 1 && t < 8 && !smack ? { clip: "teach", u: sway("teach", t, 1.3), parts: { armR: 0 } } : undefined, pose: t < 0.9 ? { aR: 1.4, eR: 0.7, aL: 1.5, eL: 0.2, bow: 0.12 } : smack ? { aR: 1.1, eR: 0.1, aL: big ? 1.1 : 0.3, eL: 0.2, bow: 0.55, lL: 0.6, kL: -0.5, lR: -0.5 } : t > 8 ? { aR: 2.8, eR: 0.6, aL: big ? 2.8 : 0.5, eL: 0.6, bow: -0.2, nod: 0.1 } : { aR: 0.75, eR: 1.5, hR: -0.3, aL: 1.35 + sin(t * 3) * 0.25, eL: 0.9 + sin(t * 4.3) * 0.4, oL: 0.2, twist: sin(t * 0.9) * 0.3, look: sin(t * 0.9) * 0.4, nod: sin(t * 2) * 0.08, lL: sin(t * 1.3) * 0.12 }, x: d * (near * 0.75 + (t < 8 ? sin(t * 0.8) * 0.18 : 0)), mood: smack ? "fierce" : t > 10.2 ? "proud" : "calm", snap: smack ? 40 : 12 },
          to: t > 9.8 ? fall(9.8) : { pose: sat > 0.5 ? { ...sitting, bow: 0.05 + nodding * 0.45 + (hit(8.6, 0.4) ? -0.5 : 0), nod: nodding * 0.6 + sin(t * 1.5) * 0.06 * nodding, tilt: nodding * 0.3, lift: 0 } : SCARED, y: sat > 0.5 ? 0.06 : 0, x: 0, mood: hit(8.6, 1.1) ? "shocked" : t < 1.6 ? "shocked" : t < 3.6 ? "tired" : t < 5.2 ? "sleepy" : "asleep", snap: 12 },
        };
      }
      case "pleeboo": {
        const fly = (t - 3.25) / 0.35;
        const back = (t - 3.65) / 0.65;
        hand(me, "handR", this.a);
        if (fly < 0) this.show("camera", this.a.x + d * 0.06, this.a.y + 0.22, this.a.z + 0.1, 0, t < 2.1 ? -d * PI / 2 : d * PI / 2, 0, 0.8);
        else if (fly < 1) this.show("camera", lerp(bx + d * 0.5, vx - d * 0.2, fly), 2.2 - fly * 0.2, 0.2, t * 20, 0, t * 14, 1.2);
        else if (back < 1) this.show("camera", vx - d * 0.2, 2 + sin(back * PI) * 2.6, 0.25, t * 9, t * 4, t * 11, 1.2);
        else this.show("camera", vx + d * 0.7, 0.18, 0.7, 0.2, 0.6, 1.4, 1.2);
        if (this.first("c1", t > 3.6)) { fx.spark(vx, 2, 0.3, 0x9fdcff, 26, 7); fx.shake(0.7); }
        if (this.first("c2", t > 4.3)) { fx.spark(vx, 2.2, 0.3, 0xffffff, 40, 9); fx.shake(1); fx.ring(vx, 0.15, 0, 0x9fdcff, 8); }
        return {
          by: { pose: t < 2.1 ? { aR: 1.05, eR: 0.35, oR: 0.1, aL: 1.9 + sin(t * 9) * 0.12, oL: 0.8, eL: 1.2, spin: 0, split: 0.2, tilt: 0.12, roll: sin(t * 4) * 0.08 } : t < 3 ? { aR: 1.6, eR: 0.1, split: 0.2, bow: 0.12, aL: 0.5, oL: 0.5, eL: 1.2 } : t < 3.24 ? { aR: 2.9, eR: 1, twist: -0.6, bow: -0.25, split: 0.2 } : t < 3.6 ? { aR: 1.2, eR: 0, twist: 0.7, bow: 0.45, lL: 0.6, kL: -0.5, lR: -0.5 } : { aR: 1.1, eR: 1.4, hR: 0.2, aL: 1.7 + sin(t * 5) * 0.15, oL: 0.6, eL: 1, split: 0.2, roll: sin(t * 3) * 0.06, spin: -0.45 }, mood: "happy", snap: 22 },
          to: t > 4.3 ? { ...fall(4.3), x: d * 0.1 } : { pose: hit(3.6, 0.8) ? { ...HURT, bow: -0.2, roll: sin(t * 18) * 0.12 } : t < 2.2 ? { tilt: 0.15 } : t < 3.2 ? { aL: 2.3, oL: 0.6, eL: 0.6 + sin(t * 14) * 0.3, tilt: -0.12 } : SCARED, mood: t < 2 ? "calm" : t < 3.2 ? "happy" : "dizzy" },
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
        const beat = t < 1.9;
        this.show("clock", X, 2.75 + sin(t) * 0.05, -2.6, 0, 0, 0, 0.74 * step(0.2, 0.7, t) * (1 - step(5.7, 6.2, t)) + 0.001);
        if (this.things.minute) { const sp = t > 2.4 ? 9 : 1; this.things.minute.rotation.z = -t * sp; this.things.hour.rotation.z = (-t * sp) / 12 - 1; }
        for (let i = 0; i < 5; i += 1) if (this.first(`c${i}`, t > 0.35 + i * 0.3)) { fx.ring(bx, 1.7, 0.1, 0xffc94a, 3.6); fx.shake(0.18); }
        const near = step(2.5, 2.8, t);
        [2.9, 3.2, 3.5, 3.8, 4.1].forEach((h, i) => { if (this.first(`p${i}`, t > h)) { fx.spark(vx - d * 0.2, 1.7, 0.3, 0xffd45a, 10, 5); fx.shake(0.22); } });
        if (this.first("up", t > 5)) { fx.shake(1.1); fx.spark(vx, 2, 0.3, 0xffc94a, 44, 10); fx.ring(vx, 1.6, 0, 0xffc94a, 8); }
        const l = Math.floor((t - 2.85) / 0.15) % 2 === 0;
        const th = abs(sin((t - 0.2) * (PI / 0.3)));
        return {
          by: { pose: beat ? { aL: 1.05, aR: 1.05, eL: 2.1 - (Math.floor(t / 0.3) % 2 ? th * 0.5 : 0), eR: 2.1 - (Math.floor(t / 0.3) % 2 ? 0 : th * 0.5), hL: -0.9, hR: -0.9, bow: -0.22, nod: -0.25 } : t < 2.5 ? { aL: 1.55, eL: 0.6, aR: 0.3, bow: 0.15 } : t < 4.4 ? JAB(l) : t < 4.85 ? { aR: -0.6, eR: 1.6, bow: 0.55, twist: -0.6, lL: 1.1, kL: -1.7, lR: 0.4, kR: -1.2 } : t < 5.5 ? { aR: 2.8, eR: 0.4, bow: -0.25, twist: 0.6, nod: -0.3, lift: 0.3 } : { aL: 1.5, eL: 1.2, aR: 0.4, eR: 1.4, hR: -0.8, bow: -0.08 }, x: d * near * 0.95, mood: beat || (t > 2.4 && t < 5.4) ? "fierce" : "proud", snap: 30 },
          to: t > 5 ? { ...fall(5), y: max(0, sin(min(1, (t - 5) / 0.8) * PI)) * 1.8 } : { pose: t > 2.9 ? { ...HURT, roll: sin(t * 21) * 0.2, twist: sin(t * 21) * 0.4 } : t > 1.6 && t < 2.4 ? { aL: 1.2, eL: 1.7, hL: -0.3, nod: 0.3, twist: 0.1 } : SCARED, snap: 24, mood: t > 1.6 && t < 2.4 ? "shocked" : undefined },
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
      ["Please sit down", "Intercultural competence", "development in international", "higher education", "(a short introduction, 212 slides)"],
      ["Slide 3 of 212", "• What is competence?", "• What is culture?", "• What is what?", "• Why are you yawning?"],
      ["Slide 41 of 212", "• Contact alone is not enough", "• Living abroad ≠ learning abroad", "• Reflection! Reflection! Reflection!"],
      ["Slide 84 of 212", "My research:", "how it really develops, over time,", "in real students, in real classrooms"],
      ["Slide 127 of 212", "• The interviews (all of them)", "• The codes (also all of them)", "• The codes of the codes"],
      ["Slide 163: Methodology", "• Part 1 of 9", "• This will be on the exam"],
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
    return Promise.all(this.boys.map((r) => r.ready));
  }

  dispose() {
    this.junk.forEach((j) => j.dispose());
  }
}

export const tallOf = (l: Look) => l.tall * SCALE;
