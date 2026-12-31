import * as THREE from "three";
import { ATTACKS, FLASH, kicks, superOf, type AttackId, type DropId } from "@/lib/play/fight/rules";
import { castOf, SCALE } from "@/lib/play/race/cast";
import { LEVELS, type Beat, type PoseId, type Step } from "@/lib/play/story/levels";
import { bend, makePaint, Shape } from "../race/models";
import { bodyOf, type Drive } from "../race/motion";
import { buildRig, type Rig } from "../race/people";
import { Mirror, Post } from "../race/post";
import { Pace, warm } from "../race/power";
import { FEEL, Pool } from "../race/world";
import { finOf } from "../fight/finishers";
import type { Fighter } from "../fight/engine";
import { Cat } from "../fight/lulu";
import { aimOf, applyPose, forget, headOf, LYING, poseFrom, poseOf, type Q, type Show } from "../fight/poses";
import { Supers, type Fx } from "../fight/supers";
import type { Actor, Story, StoryEvent } from "./engine";
import { DECK, Scenery, skyOf } from "./scenery";

/*
 * Draws the story: as many people as there are, wherever they are standing,
 * with the camera walking alongside. The bodies, the blows and the power ups
 * are the ring's; the places are from scenery.ts.
 */

type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; life: number; age: number; c: THREE.Color; grow: number; spin: number; fall: number };
type Ring = { x: number; y: number; z: number; size: number; age: number; c: THREE.Color; flat: boolean };
type Words = { el: HTMLDivElement; who: Actor | null; until: number; double?: boolean };
type Bar = { el: HTMLDivElement; fill: HTMLElement };
/** Somebody's body, and everything about it that carries over from one frame to the next. */
type Doll = {
  rig: Rig; frame: THREE.Group; gun: THREE.Object3D | null; flash: THREE.Mesh | null;
  base: number; z: number; shift: number; size: number; ph: number; wasX: number;
  mark: THREE.Vector3; limbAt: THREE.Vector3; limbV: THREE.Vector3; limbOn: string;
};

const { sin, cos, abs, min, max, PI } = Math;
const clamp = (x: number, lo: number, hi: number) => max(lo, min(hi, x));
const smooth = (x: number) => { const v = clamp(x, 0, 1); return v * v * (3 - 2 * v); };
const HALO: Record<DropId, THREE.Color> = { biryani: new THREE.Color(0xffb52e), chai: new THREE.Color(0xff6a3a), mirchi: new THREE.Color(0xff2a2a), nazar: new THREE.Color(0x3a8aff) };
/** With their back to you, whichever way they were facing. */
const AWAY = PI / 2 + 0.42;
const FIGHTING = { stage: "fight", t: 0, st: 0 };

/** What the script asks for, for as long as it asks. */
function posed(id: PoseId, t: number): Show {
  const still = (q: Q, more: Partial<Show> = {}): Show => ({ pose: poseFrom(q), snap: 9, key: id, feet: "plant", ...more });
  switch (id) {
    case "study": return still({ lL: 1.5, lR: 1.45, kL: -1.5, kR: -1.45, split: 0.09, aL: 1.05, aR: 1 + sin(t * 5) * 0.03, eL: 1.35, eR: 1.1 + sin(t * 7) * 0.08, hL: -0.3, bow: 0.34 + sin(t * 0.8) * 0.05, nod: 0.38 + max(0, sin(t * 0.6)) * 0.25, lift: 0.06 }, { feet: "free" });
    case "stream": return still({ lL: 1.5, lR: 1.45, kL: -1.5, kR: -1.45, split: 0.14, aL: 0.95 + sin(t * 9) * 0.03, aR: 0.95 + sin(t * 13) * 0.05, eL: 0.75, eR: 0.75, oL: 0.05, oR: 0.05, bow: 0.12 + sin(t * 1.3) * 0.05, nod: 0.05 + sin(t * 6) * 0.05, look: sin(t * 0.7) * 0.12, lift: 0.06 }, { feet: "free" });
    case "sit": return still({ lL: 1.5, lR: 1.42, kL: -1.45, kR: -1.55, split: 0.03, aL: 0.6, aR: 0.55, eL: 0.95, eR: 1, hL: -0.35, hR: -0.35, bow: -0.06, nod: 0.02 + sin(t * 1.2) * 0.03, lift: 0.06 }, { feet: "free" });
    case "tied": return still({ aL: -0.35, aR: -0.35, oL: 0.05, oR: 0.05, eL: 0.6, eR: 0.6, hL: -0.7, hR: -0.7, bow: 0.12 + sin(t * 7) * 0.05, roll: sin(t * 5) * 0.09, nod: 0.18, look: sin(t * 2.2) * 0.3, split: 0 });
    case "cry": return still({ aL: 1.75, aR: 1.75, eL: 2.15, eR: 2.15, hL: -0.4, hR: -0.4, oL: 0, oR: 0, bow: 0.5 + sin(t * 9) * 0.05, nod: 0.42, lL: 0.3, kL: -0.5, lR: 0.1, kR: -0.5 });
    case "phone": return still({ aR: 1.5, eR: 2.35, hR: 0.25, oR: 0.4, aL: 0.4 + sin(t * 4) * 0.3, eL: 1.3, tilt: -0.15, look: 0.3 });
    case "plead": return still({ aL: 1.05 + sin(t * 4.2) * 0.14, aR: 1.05 - sin(t * 3.7) * 0.14, eL: 0.85, eR: 0.85, oL: 0.35, oR: 0.35, hL: 0.4, hR: 0.4, bow: 0.18, nod: -0.05 });
    case "arms": return still({ aL: 0.95, aR: 0.95, eL: 1.75, eR: 1.75, hL: -1.15, hR: -1.15, nod: -0.05 });
    case "salute": return still({ aR: 1.7, eR: 2.35, oR: 0.75, hR: 0.1, aL: 0.02, eL: 0.1, bow: -0.06, split: 0 });
    case "hero": return still({ aR: 2.8, eR: 0.15, oR: 0.15, aL: 0.3, eL: 1.5, oL: 0.6, hL: -0.7, bow: -0.12, nod: -0.2, split: 0.18 });
    case "dead": return { pose: poseFrom(LYING), snap: 18, key: "lie", feet: "free", limp: 0.95 };
  }
}

/** Mujahid has given up on standing. */
function ape(f: Actor, ph: number, t: number): Show {
  if (f.move?.k === "fart") {
    const k = f.move.t, out = k > 0.5;
    return { pose: poseFrom({ spin: PI * smooth(k / 0.3) * (1 - smooth((k - 0.8) / 0.2)), bow: 1.2 + (out ? sin(t * 60) * 0.05 : 0), nod: -0.5, look: 0.5, lL: 0.95, kL: -1.05, lR: 0.95, kR: -1.05, split: 0.18, aL: 1.2, aR: 1.2, eL: 0.35, eR: 0.35 }), snap: 14, key: "fart", feet: "plant" };
  }
  if (abs(f.vx) > 0.35) return { pose: poseFrom({ bow: 0.98 + sin(ph * 2) * 0.06, nod: -0.85, roll: sin(ph) * 0.24, twist: sin(ph) * 0.35, aL: 1.15 + sin(ph) * 0.65, aR: 1.15 - sin(ph) * 0.65, eL: 0.12, eR: 0.12, oL: 0.22, oR: 0.22, lL: 0.85 - sin(ph) * 0.5, lR: 0.85 + sin(ph) * 0.5, kL: -1.15 - max(0, cos(ph)) * 0.5, kR: -1.15 - max(0, -cos(ph)) * 0.5, split: 0.2 }), snap: 20, key: "ape", feet: "gait", phase: ph };
  // Standing about: scratches, and now and then beats the chest.
  const k = (t * 0.35 + f.n * 0.37) % 1, beat = k > 0.72;
  return { pose: poseFrom({ bow: beat ? 0.25 : 0.85 + sin(t * 2) * 0.05, nod: beat ? -0.4 : -0.7, ...(beat ? { aL: 0.95 + max(0, sin(t * 17)) * 0.4, aR: 0.95 + max(0, -sin(t * 17)) * 0.4, eL: 2, eR: 2, hL: -0.6, hR: -0.6, oL: 0.5, oR: 0.5 } : { aL: 0.95 + sin(t * 2.3) * 0.08, aR: 0.95 - sin(t * 2.3) * 0.08, eL: 0.15, eR: 0.15, oL: 0.2, oR: 0.2 }), roll: sin(t * 1.7) * 0.08, lL: 0.8, lR: 0.7, kL: -1.15, kR: -1.05, split: 0.2 }), snap: 10, key: `aped${beat}`, feet: "plant" };
}

/** Hand over hand, or over the edge. */
function scaling(f: Actor, up: number): Show {
  const c = f.climb!;
  if (c.kind === "ladder") { const a = up * 4.4; return { pose: poseFrom({ aL: 2.35 + sin(a) * 0.4, aR: 2.35 - sin(a) * 0.4, eL: 0.75 - sin(a) * 0.4, eR: 0.75 + sin(a) * 0.4, oL: 0.05, oR: 0.05, lL: 0.75 - sin(a) * 0.5, lR: 0.75 + sin(a) * 0.5, kL: -1.15 + sin(a) * 0.45, kR: -1.15 - sin(a) * 0.45, bow: 0.05, nod: -0.25 }), snap: 20, key: "ladder", feet: "free" }; }
  const u = c.t / 0.42;
  return { pose: poseFrom(u < 0.5 ? { aL: 2.8, aR: 2.8, eL: 0.25 + u, eR: 0.25 + u, lL: 0.3, lR: 0.7, kL: -0.6, kR: -1.2, nod: -0.4 } : { aL: 0.7, aR: 0.7, eL: 0.4, eR: 0.4, lL: 1.7, kL: -2, lR: 0.5, kR: -1.2, bow: 0.7 }), snap: 24, key: "ledge", feet: "free" };
}

function soldiering(f: Actor, ph: number): Show | null {
  const aiming = f.brain.aim > 0 || f.shot < 0.35;
  if (aiming) return { pose: poseFrom({ aL: 1.5 + f.slope * 0.8, eL: 0.25, oL: -0.25, aR: 1.25 + f.slope * 0.7, eR: 1.1, oR: 0.2, twist: -0.25, bow: f.shot < 0.09 ? -0.04 : 0.1, nod: 0.08 - f.slope * 0.4, ...(f.kneel ? { lL: 1.45, kL: -1.5, lR: -0.1, kR: -1.5 } : { lL: 0.35, kL: -0.3, lR: -0.35, kR: -0.1 }) }), snap: 18, key: `aim${f.kneel}`, feet: f.kneel ? "free" : "plant" };
  if (abs(f.vx) > 0.35) return { pose: poseFrom({ lL: sin(ph) * 0.75, lR: -sin(ph) * 0.75, kL: -max(0, cos(ph)) * 1.3 - 0.2, kR: -max(0, -cos(ph)) * 1.3 - 0.2, bow: 0.22, aL: 1.1, aR: 0.8, eL: 1.1, eR: 1.5, twist: -0.1 }), snap: 20, key: "run", feet: "gait", phase: ph };
  return { pose: poseFrom({ aL: 1.05, eL: 1, oL: -0.2, aR: 0.75, eR: 1.45, oR: 0.2, bow: 0.06, lL: 0.2, kL: -0.2, lR: -0.2, kR: -0.1 }), snap: 12, key: "ready", feet: "plant" };
}

function looming(f: Actor): Show | null {
  const m = f.move;
  if (!m) return null;
  if (m.k === "stomp") {
    const up = smooth(m.t / 0.55) * (1 - smooth((m.t - 0.66) / 0.08));
    return { pose: poseFrom({ lR: 1.5 * up, kR: -1.5 * up, lL: 0.05, kL: -0.15, aL: 0.5 + up, aR: 0.5 + up * 1.2, oL: 0.8, oR: 0.8, eL: 0.6, eR: 0.6, bow: m.t > 0.72 ? 0.35 : -0.15 }), snap: 26, key: "stomp", feet: "free" };
  }
  const draw = m.t < 1, k = smooth(m.t / 0.4);
  return { pose: poseFrom(draw ? { aL: 0.2, oL: 0.75, eL: 1.05, hL: -0.7, aR: 1.45 * k, eR: 2.15 * k, oR: 0.15, hR: -0.35, bow: -0.18 * k, nod: -0.2 * k, split: 0.18 } : m.t < 2.7 ? { aL: -0.3, oL: 0.6, eL: 0.6, aR: 0.4, oR: 0.5, eR: 1.1, bow: 0.55, nod: 0.05, split: 0.22, lL: 0.4, kL: -0.35, lR: -0.35 } : { aR: 0.9, eR: 1.6, oR: 0.4, nod: -0.1, split: 0.18 }), snap: 13, key: draw ? "inhale" : "blow", feet: "plant" };
}

export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(36, 2, 0.1, 700);
  private post: Post;
  private mirror = new Mirror();
  private light: THREE.DirectionalLight;
  private key: THREE.DirectionalLight;
  readonly scenery: Scenery;
  private paint = makePaint();
  private dolls = new Map<Actor, Doll>();
  private spare = new Map<string, Doll[]>();
  private made: Doll[] = [];
  private supers: Supers;
  private cat: Cat;
  private rope: THREE.Mesh;
  private camGear: THREE.Mesh;
  private pools: Record<string, Pool> = {};
  private drops = {} as Record<DropId, Pool>;
  private bits: Bit[] = [];
  private stars: Bit[] = [];
  private puffs: Bit[] = [];
  private rings: Ring[] = [];
  private words: Words[] = [];
  private bars: Bar[] = [];
  private trash: { dispose(): void }[] = [];
  private cam = { x: 3, y: 1.8, z: 9, lx: 3, ly: 1.4, ready: false };
  private shake = 0;
  private flash = 0;
  private time = 0;
  private power = new Pace();
  private get quality() { return this.power.quality; }
  private size = { w: 1, h: 1 };
  private off: () => void;
  readonly ready: Promise<unknown>;

  constructor(private canvas: HTMLCanvasElement, private labels: HTMLElement, private g: Story) {
    bend.value.set(0, 0);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;

    this.scenery = new Scenery(this.scene, this.paint, g.level, this.mirror, this.trash);
    const a = this.scenery.air;
    this.scene.fog = new THREE.Fog(a.fog, a.near, a.far);
    // What shines on them is this sky and no other.
    const m = new THREE.ShaderMaterial({ ...skyOf(a), side: THREE.BackSide, depthWrite: false });
    const dome = new THREE.Mesh(this.scenery.sky.geometry, m);
    const only = new THREE.Scene();
    only.add(dome);
    const pm = new THREE.PMREMGenerator(r), env = pm.fromScene(only, 0.02, 0.1, 1000);
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = a.env;
    this.trash.push(env, pm, m);
    this.scene.add(this.scenery.sky);

    this.scene.add(new THREE.HemisphereLight(...a.hemi));
    this.key = new THREE.DirectionalLight(...a.key);
    this.light = new THREE.DirectionalLight(a.light[0], a.light[1]);
    this.light.castShadow = this.quality > 0;
    this.light.shadow.mapSize.setScalar(this.quality > 1 ? 2048 : 1024);
    this.light.shadow.radius = 3.4;
    const sc = this.light.shadow.camera;
    sc.left = -12; sc.right = 12; sc.top = 11; sc.bottom = -9; sc.near = 1; sc.far = 40;
    this.light.shadow.bias = -0.0006;
    this.light.shadow.normalBias = 0.03;
    this.scene.add(this.key, this.key.target, this.light, this.light.target);

    this.pool();
    const fx: Fx = {
      puff: (x, y, z, c, s, life, v = [0, 0.5, 0], grow = 1.2) => this.puff(x, y, z, c, s, life, v, grow),
      spark: (x, y, z, c, n, speed = 5, size = 1) => this.burst(n, x, y, z, size < 1 ? [c] : [c, 0xffffff], speed, size),
      star: (x, y, z, vx, vy, s = 1) => { if (this.stars.length < 150) this.stars.push({ x, y, z, vx, vy, vz: (Math.random() - 0.3) * 2, s: 0.12 * s * (0.7 + Math.random() * 0.7), life: 1.1 + Math.random() * 0.6, age: 0, c: new THREE.Color([0xffd45a, 0xfff3c0, 0xffb0e0][Math.floor(Math.random() * 3)]), grow: 0, spin: 4 + Math.random() * 8, fall: 9 }); },
      ring: (x, y, z, c, size) => this.ring(x, y, z, c, size),
      shake: (k) => { this.shake = max(this.shake, k); },
    };
    const { cast, special } = this.casting();
    this.supers = new Supers(this.scene, this.paint, special, fx);
    this.trash.push(this.supers);
    this.cat = new Cat(this.paint);
    this.cat.root.scale.multiplyScalar(1.15);
    this.trash.push(this.cat);
    this.scene.add(this.cat.root);

    const rope = new Shape();
    for (let i = 0; i < 6; i += 1) rope.ring(0.29 - abs(i - 2) * 0.008, 0.026, 0, 0.92 + i * 0.105, 0.01, i % 2 ? 0xc89a5a : 0xb5854a, { rx: PI / 2 + (i % 2 ? 0.07 : -0.06), seg: 26, sz: 1 });
    this.rope = new THREE.Mesh(rope.lock([[0.24, 1.1, 0.2], [0.34, 0.8, 0.25], [0.28, 0.5, 0.3]], 0.026, 0xc89a5a, { seg: 8 }).done(), this.paint);
    this.camGear = new THREE.Mesh(new Shape().cyl(0.021, 0.021, 0.13, 0, -0.01, 0, 0x26262e).box(0.15, 0.1, 0.07, 0, 0.115, 0, 0x17171c, { r: 0.014 }).cyl(0.036, 0.038, 0.06, 0, 0.115, 0.06, 0x26262e, { rx: PI / 2 }).cyl(0.028, 0.028, 0.006, 0, 0.115, 0.092, 0x4ab8ff, { rx: PI / 2, glow: 0.7 }).ball(0.012, 0.055, 0.17, 0.036, 0xff2a2a, { glow: 4 }).done(), this.paint);
    for (const q of [this.rope, this.camGear]) { q.visible = false; q.castShadow = true; q.frustumCulled = false; this.trash.push(q.geometry); this.scene.add(q); }

    // Everybody in this level is dressed before it starts, so that nobody has to be sent for in the middle of it.
    for (const [look, n] of cast) for (let i = 0; i < n; i += 1) this.shelve(look, this.dress(look));
    this.ready = Promise.all([...this.made.map((d) => d.rig.ready), this.supers.ready]);

    for (let i = 0; i < 4; i += 1) {
      const el = document.createElement("div");
      el.className = "race-say fight-say";
      el.style.display = "none";
      labels.append(el);
      this.words.push({ el, who: null, until: 0 });
    }
    for (let i = 0; i < 9; i += 1) {
      const el = document.createElement("div");
      el.className = "story-hp";
      el.style.display = "none";
      const fill = document.createElement("i");
      el.append(fill);
      labels.append(el);
      this.bars.push({ el, fill });
    }

    this.post = new Post(r, this.scene, this.camera, new THREE.Vector3(...a.sun), FEEL);
    this.post.shafts = a.shafts;
    this.post.spill(...a.bloom);
    const [fogC, sunC, amount, top] = a.mist;
    (this.post.mood.fogC.value as THREE.Color).set(fogC);
    (this.post.mood.sunC.value as THREE.Color).set(sunC);
    this.post.mood.fog.value = amount;
    this.post.mood.fogTop.value = top;
    this.off = g.on((e) => this.react(e));
    this.resize();
    void this.prepare();
  }

  /** Who is in this level, how many at once, and whose power ups will be needed. */
  private casting() {
    const cast = new Map<string, number>([["saddy", 1]]), special = new Set(["saddy"]), L = this.g.level;
    const need = (look: string, n = 1) => cast.set(look, max(cast.get(look) ?? 0, n));
    if (L.pleeboo !== undefined) need("pleeboo");
    const steps = (list: Step[]) => {
      let soldiers = 0;
      for (const s of list) {
        if ("put" in s && s.put !== "lulu") { const look = s.look ?? s.put; if (look === "soldier") need(look, (soldiers += 1)); else need(look); }
        if ("join" in s) need(s.join.look, 2);
        if ("call" in s && s.call === "fuse") special.add("time");
        if ("call" in s && s.call === "jakhoTurns") special.add("jakho");
      }
    };
    for (const b of L.beats as Beat[]) {
      if ("ally" in b) need(b.ally);
      if ("talk" in b) steps(b.talk);
      if ("fight" in b) {
        const n: Record<string, number> = {};
        for (const f of b.fight) { need(f.look, (n[f.look] = (n[f.look] ?? 0) + 1)); if (f.special || f.encore) special.add(f.look); }
        for (const m of b.mid ?? []) steps(m.talk);
      }
    }
    return { cast, special: [...special] };
  }

  /* --- wardrobe ----------------------------------------------------------------------------------------- */

  private dress(look: string): Doll {
    // The good version of whoever you look at most; the plain one for a crowd.
    const crowd = this.g.n === LEVELS.length - 1 && !["saddy", "lilichka"].includes(look);
    const rig = buildRig(castOf(look), { fine: look !== "soldier" && look !== "mujahid" && look !== "pleeboo" && !crowd });
    const frame = new THREE.Group();
    frame.add(rig.root);
    frame.visible = false;
    this.scene.add(frame);
    this.trash.push(rig);
    let gun: THREE.Object3D | null = null, flash: THREE.Mesh | null = null;
    if (look === "soldier") {
      gun = new THREE.Mesh(this.rifle(), this.paint);
      gun.castShadow = true;
      flash = new THREE.Mesh(this.blaze!.geo, this.blaze!.mat);
      flash.position.set(0, 0.03, 1.05);
      gun.add(flash);
      gun.visible = false;
      this.scene.add(gun);
    }
    const d: Doll = { rig, frame, gun, flash, base: 0, z: 0, shift: 0, size: 1, ph: 0, wasX: 0, mark: new THREE.Vector3(), limbAt: new THREE.Vector3(), limbV: new THREE.Vector3(), limbOn: "" };
    this.made.push(d);
    return d;
  }
  private blaze: { geo: THREE.BufferGeometry; mat: THREE.Material } | null = null;
  private gunGeo: THREE.BufferGeometry | null = null;
  private rifle() {
    if (!this.gunGeo) {
      this.gunGeo = new Shape().box(0.075, 0.13, 0.62, 0, 0, 0, 0x23241c).cyl(0.02, 0.02, 0.5, 0, 0.03, 0.52, 0x15151a, { rx: PI / 2 }).box(0.055, 0.26, 0.1, 0, -0.17, 0.12, 0x15151a, { rx: 0.25 }).box(0.055, 0.15, 0.34, 0, -0.04, -0.42, 0x5a3a20).box(0.05, 0.16, 0.07, 0, -0.13, -0.14, 0x15151a, { rx: -0.3 }).done();
      const geo = new THREE.ConeGeometry(0.17, 0.62, 7);
      geo.rotateX(PI / 2);
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 2.6, 0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      this.blaze = { geo, mat };
      this.trash.push(this.gunGeo, geo, mat);
    }
    return this.gunGeo;
  }
  private shelve(look: string, d: Doll) { const l = this.spare.get(look) ?? []; l.push(d); this.spare.set(look, l); }
  private doll(a: Actor): Doll {
    let d = this.dolls.get(a);
    if (d) return d;
    d = this.spare.get(a.look)?.pop() ?? this.dress(a.look);
    forget(d.rig);
    Object.assign(d, { base: a.base, z: this.depth(a), shift: 0, size: a.scale, limbOn: "", wasX: a.x });
    d.frame.visible = true;
    d.rig.root.visible = true;
    this.dolls.set(a, d);
    return d;
  }
  private tidy() {
    for (const [a, d] of this.dolls) if (!this.g.all.includes(a)) {
      d.frame.visible = false;
      if (d.gun) d.gun.visible = false;
      this.dolls.delete(a);
      this.shelve(a.look, d);
    }
  }

  private pool() {
    const mk = (n: string, s: Shape, count: number) => { const g = s.done(); this.trash.push(g); this.pools[n] = new Pool(g, this.paint, count, this.scene, false, true); };
    mk("bit", new Shape().ball(0.036, 0, 0, 0, 0xffffff, { seg: 6, glow: 1.8 }), 260);
    mk("ring", new Shape().ring(1, 0.014, 0, 0, 0, 0xffffff, { glow: 2.4, seg: 56 }), 18);
    mk("wave", new Shape().ring(1, 0.09, 0, 0, 0, 0xffffff, { glow: 1.6, seg: 56 }), 4);
    mk("halo", new Shape().ring(0.5, 0.03, 0, 0.03, 0, 0xffffff, { rx: PI / 2, glow: 2.4, seg: 28 }), 14);
    mk("shot", new Shape().box(0.75, 0.05, 0.05, 0, 0, 0, 0xffd070, { r: 0, glow: 5 }).ball(0.06, 0.34, 0, 0, 0xffffff, { glow: 5, seg: 8 }), 40);
    mk("chair", new Shape().box(0.8, 0.09, 0.75, 0, 0.62, 0, 0x8a4a22).box(0.09, 0.95, 0.75, -0.4, 1.1, 0, 0x8a4a22).box(0.07, 0.62, 0.07, -0.34, 0.31, 0.32, 0x5a2c14).box(0.07, 0.62, 0.07, -0.34, 0.31, -0.32, 0x5a2c14).box(0.07, 0.62, 0.07, 0.36, 0.31, 0.32, 0x5a2c14).box(0.07, 0.62, 0.07, 0.36, 0.31, -0.32, 0x5a2c14), 12);
    const s = new THREE.Shape();
    for (let i = 0; i <= 10; i += 1) { const r = i % 2 ? 0.45 : 1, a = (i / 10) * PI * 2 + PI / 2; if (i) s.lineTo(cos(a) * r, sin(a) * r); else s.moveTo(cos(a) * r, sin(a) * r); }
    mk("star", new Shape().add(new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false }), 0, 0, 0, 0xffffff, { glow: 1.5 }), 150);
    const drop = (k: DropId, q: Shape) => { const g = q.done(); this.trash.push(g); this.drops[k] = new Pool(g, this.paint, 9, this.scene, true); };
    const b = new Shape().lathe([[0.02, 0], [0.24, 0.01], [0.34, 0.07], [0.32, 0.075], [0.02, 0.03]], 0, -0.12, 0, 0xf6f0e2).ball(0.25, 0, -0.06, 0, 0xffb52e, { sy: 0.62, glow: 0.35 });
    for (let i = 0; i < 26; i += 1) { const a = i * 2.4, r = 0.21 * Math.sqrt(i / 26); b.cap(0.012, 0.05, cos(a) * r, -0.06 + 0.155 * Math.sqrt(max(0, 1 - (r / 0.25) ** 2)), sin(a) * r, i % 3 ? 0xfff6dc : 0xff7a1a, { rx: a, rz: a * 2, seg: 5, glow: 0.3 }); }
    drop("biryani", b.ball(0.06, 0.08, 0.1, 0.06, 0x9c4a22).ball(0.055, -0.09, 0.1, -0.02, 0x8a3c1a).cap(0.018, 0.12, 0, 0.13, 0.08, 0x3fae3a, { rz: 1.2, glow: 0.4 }));
    drop("chai", new Shape().lathe([[0.001, -0.2], [0.1, -0.2], [0.13, -0.12], [0.085, 0.0], [0.13, 0.16], [0.12, 0.16]], 0, 0, 0, 0xc23a10, { glow: 0.7 }).cyl(0.135, 0.128, 0.02, 0, 0.165, 0, 0xfff3dd, { glow: 0.3 }).lathe([[0.02, 0], [0.2, 0.01], [0.24, 0.045], [0.22, 0.045]], 0, -0.24, 0, 0xffffff));
    drop("mirchi", new Shape().lock([[0, 0.2, 0], [0.03, 0.08, 0], [0.02, -0.08, 0], [-0.08, -0.26, 0]], 0.09, 0xff1f1f, { glow: 0.5 }).lock([[0, 0.17, 0], [0.01, 0.25, 0], [0.06, 0.32, 0]], 0.03, 0x3fae3a, { glow: 0.3 }));
    drop("nazar", new Shape().ball(0.26, 0, 0, 0, 0x1433c8, { sz: 0.36, glow: 0.5, seg: 24 }).ball(0.175, 0, 0, 0.045, 0xffffff, { sz: 0.36, glow: 0.3, seg: 20 }).ball(0.125, 0, 0, 0.075, 0x4ab8ff, { sz: 0.36, glow: 0.7, seg: 18 }).ball(0.065, 0, 0, 0.105, 0x05060c, { sz: 0.36, seg: 14 }));
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!, gr = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, "rgba(255,255,255,.7)"); gr.addColorStop(0.5, "rgba(255,255,255,.3)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
    const soft = new THREE.CanvasTexture(c), mat = new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, opacity: 0.5 }), quad = new THREE.PlaneGeometry(1, 1);
    this.trash.push(soft, mat, quad);
    this.pools.puff = new Pool(quad, mat, 280, this.scene, false, true);
    this.pools.puff.mesh.renderOrder = 5;
  }

  /* --- sparks and dust ------------------------------------------------------------------------------------ */

  private burst(n: number, x: number, y: number, z: number, colors: number[], power: number, size = 1) {
    for (let i = 0; i < n && this.bits.length < 255; i += 1) {
      const a = Math.random() * PI * 2, u = 0.3 + Math.random() * 0.7;
      this.bits.push({ x, y, z, vx: cos(a) * power * u, vy: sin(a) * power * u * 0.8 + power * 0.25, vz: (Math.random() - 0.3) * power * 0.5, s: size * (0.5 + Math.random()), life: 0.35 + Math.random() * 0.4, age: 0, c: new THREE.Color(colors[i % colors.length]), grow: 0, spin: Math.random() * 14, fall: 14 });
    }
  }
  private puff(x: number, y: number, z: number, c: number, s: number, life: number, v: [number, number, number], grow = 1.4) {
    if (this.puffs.length < 275) this.puffs.push({ x, y, z, vx: v[0], vy: v[1], vz: v[2], s, life, age: 0, c: new THREE.Color(c), grow, spin: Math.random() - 0.5, fall: 0 });
  }
  private ring(x: number, y: number, z: number, c: number, size: number, flat = y < 0.4) {
    if (this.rings.length < 18) this.rings.push({ x, y, z, size, age: 0, c: new THREE.Color(c), flat });
  }
  private dust(a: Actor, n: number, wide = 3) { for (let i = 0; i < n; i += 1) this.puff(a.x + (Math.random() - 0.5) * 0.9 * a.scale, a.base + 0.1, this.zOf(a) + 0.3, this.scenery.air.dust, 0.4 * a.scale, 0.55, [(Math.random() - 0.5) * wide, 0.5, 0]); }
  private zOf(a: Fighter) { return this.dolls.get(a as Actor)?.z ?? 0; }

  private struck(v: Actor, by: Actor, a: AttackId, blocked: boolean, saved: boolean) {
    const at = ATTACKS[a], d = this.doll(by), z = this.zOf(v), tall = castOf(v.look).tall * SCALE * v.scale;
    const aim = aimOf(by), true_ = aim && abs(d.mark.x - v.x) < 0.9 * v.scale;
    const y = true_ ? d.mark.y : v.base + v.y + tall * (at.low ? 0.15 : kicks(a) || a === "sig" ? 0.62 : v.crouch ? 0.6 : 0.86);
    const x = true_ ? d.mark.x + by.face * 0.08 : v.x - by.face * 0.25;
    const dir = d.limbV.clone().multiply(new THREE.Vector3(by.face, 1, 1));
    dir.x = max(dir.x, 2, abs(dir.z) * 1.2);
    dir.normalize().multiply(new THREE.Vector3(by.face, 0.5, 1));
    if (a === "upper") dir.y = 0.7;
    v.side = abs(dir.z) > 0.25 ? -Math.sign(dir.z) * by.face : aim?.limbs[0]?.endsWith("L") ? 1 : -1;
    if (saved) { this.burst(26, x, y, z + 0.2, [0x2a7bff, 0xffffff], 8); this.ring(x, y, z + 0.2, 0x4ab8ff, 2.4, false); return; }
    this.burst(blocked ? 8 : at.heavy ? 24 : 12, x, y, z + 0.25, v.mad ? [0x9a3dff, 0xffffff] : blocked ? [0x9ad8ff, 0xffffff] : by.hot > 0 ? [0xff5a1f, 0xffd23f] : [0xffd23f, 0xffffff, 0xff8a3d], at.heavy ? 9 : 6);
    if (at.heavy && !blocked) this.ring(x, y, z + 0.2, v.mad ? 0x9a3dff : 0xffe3a0, 2.2, false);
    const mine = by.team === "me" || v.team === "me";
    this.shake = max(this.shake, (blocked ? 0.12 : at.heavy ? 0.45 : 0.18) * (mine ? 1 : 0.3));
    const up = (y - v.base - v.y) / tall, part = at.low ? "legL" : up < 0.72 && !v.crouch ? "chest" : "head";
    bodyOf(this.doll(v).rig).hit(part, dir, ((blocked ? 2.5 : at.fells ? 12 : part === "chest" && !at.fells ? 6.5 : at.heavy ? 9 : 5.5) / v.kit.weight) * (v.mad || v.scale > 1.3 ? 0.4 : 1));
  }

  private react(e: StoryEvent) {
    const W = (f: Fighter) => f as Actor;
    const up = (f: Fighter) => W(f).base + f.y;
    switch (e.e) {
      case "hit": this.struck(W(e.who), W(e.by), e.a, e.blocked, Boolean(e.saved)); break;
      case "knock": {
        const d = this.doll(W(e.who)), b = d.rig.bones, at = b ? b[e.spot].getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(e.who.x, up(e.who) + 1.5, d.z);
        bodyOf(d.rig).hit(e.spot === "head" ? "head" : "chest", new THREE.Vector3(e.by.face, 0.15, 0), e.last ? 9 : 4);
        this.burst(e.last ? 30 : 10, at.x, at.y, at.z + 0.2, [0xffffff, 0xffd23f], e.last ? 8 : 4);
        if (e.last) this.ring(at.x, at.y, at.z + 0.2, 0xffffff, 3.4, false);
        this.shake = max(this.shake, e.last ? 0.7 : 0.3);
        break;
      }
      case "smoke": for (let i = 0; i < 34; i += 1) this.puff(e.who.x + (Math.random() - 0.5) * 1.1, up(e.who) + 0.2 + Math.random() * 2, this.zOf(e.who) + 0.3, [0x4a4f45, 0x5d6356, 0x3a3f36][i % 3], 0.9, 0.7, [(Math.random() - 0.5) * 1.4, 0.5, 0]); break;
      case "beat": if (!e.soft) bodyOf(this.doll(W(e.who)).rig).hit(e.last ? "chest" : e.i % 2 ? "head" : "chest", new THREE.Vector3(-e.who.face, e.last ? 0.6 : 0.1, 0), e.last ? 13 : 6); break;
      case "foil": { const x = e.who.x + e.who.face * 0.45, y = up(e.who); this.burst(46, x, y + 1.35, 0.25, [0x7fe8ff, 0xffffff, 0x4ab8ff], 9); this.ring(x, y + 1.3, 0.2, 0x7fe8ff, 3.6, false); this.shake = max(this.shake, 0.5); break; }
      case "land": this.dust(W(e.who), 4); break;
      case "dash": this.dust(W(e.who), 5); break;
      case "thud": this.shake = 0.8; this.ring(e.who.x, W(e.who).base + 0.1, this.zOf(e.who), 0xffe3a0, 6, true); bodyOf(this.doll(W(e.who)).rig).hit("chest", new THREE.Vector3(0, 0.6, 0.2), 9); break;
      case "down": this.shake = max(this.shake, 0.3); this.dust(W(e.who), 7, 4); break;
      case "jump": this.dust(W(e.who), 3); break;
      case "climb": this.dust(W(e.who), 2, 1); break;
      case "pick": this.burst(34, e.who.x, up(e.who) + 1.4, 0.3, { biryani: [0xffb52e, 0xfff3c0], chai: [0xff5a2a, 0xffffff], mirchi: [0xff1f1f, 0xffd23f], nazar: [0x2a7bff, 0xffffff] }[e.kind], 6); this.ring(e.who.x, up(e.who) + 0.1, this.zOf(e.who), 0xffd23f, 2.6, true); break;
      case "full": if (W(e.who).team === "me" || e.who.xp >= 100) { this.ring(e.who.x, up(e.who) + 0.1, this.zOf(e.who), W(e.who).team === "me" ? 0xffd23f : 0xff3d5a, 4, true); this.burst(30, e.who.x, up(e.who) + 1, 0.2, W(e.who).team === "me" ? [0xffd23f, 0xff3d9a] : [0xff3d5a, 0xff8a3d], 7); } break;
      case "super": this.flash = 1; this.shake = 0.4; break;
      case "ko": { const a = W(e.who); this.shake = max(this.shake, a.look === "soldier" ? 0.4 : 0.9); if (a.look !== "soldier") this.flash = max(this.flash, 0.4); this.burst(30, a.x, up(a) + 1.2, this.zOf(a) + 0.3, [0xffffff, 0xffd23f, 0xff5a3d], 9); break; }
      case "poof": { const a = e.who; for (let i = 0; i < 26; i += 1) this.puff(a.x + (Math.random() - 0.5) * 1.2, up(a) + 0.2 + Math.random() * 2, this.zOf(a) + 0.4, a.team === "me" ? [0xffd23f, 0xfff6d0][i % 2] : [0xf4f0ff, 0xd8c8f0][i % 2], 0.6, 0.7, [(Math.random() - 0.5) * 3, 0.8, 0], 1.6); if (a.team === "me") this.ring(a.x, up(a) + 0.1, 0, 0xffd23f, 5, true); break; }
      case "grow": { const a = e.who; this.shake = 1; this.ring(a.x, 0.15, 0, 0xffd45a, 9, true); this.burst(60, a.x, 1.8, 0.4, [0xffe9a0, 0xffffff], 10); break; }
      case "stomp": this.shake = 1.1; this.dust(e.who, 14, 8); break;
      case "blade": this.shake = 0.6; this.burst(20, e.x, 1.4, 0.3, [0xffd070, 0xffffff], 8); break;
      case "shoot": this.burst(3, e.x, e.y, 0.1, [0xffd070], 3, 0.8); break;
      case "ping": this.burst(e.blocked ? 7 : 12, e.x, e.y, 0.3, e.blocked ? [0x9ad8ff, 0xffffff] : [0xff5a3d, 0xffd23f], 6); this.shake = max(this.shake, 0.2); break;
      case "life": if (e.got) { const m = this.g.me; for (let i = 0; i < 40; i += 1) this.stars.push({ x: m.x + (Math.random() - 0.5) * 2, y: up(m) + 1 + Math.random() * 2, z: 0.3, vx: (Math.random() - 0.5) * 6, vy: 3 + Math.random() * 5, vz: 0, s: 0.12, life: 1.6, age: 0, c: new THREE.Color([0xffd23f, 0xff3d9a, 0x2de2e6][i % 3]), grow: 0, spin: 6, fall: 8 }); } break;
      case "swing": if (e.a === "sig" && e.who.look === "mujahid") for (let i = 0; i < 16; i += 1) this.puff(e.who.x + (Math.random() - 0.5), up(e.who) + 0.3 + Math.random() * 1.8, 0.3, [0x4a4f45, 0x5d6356, 0x3a3f36][i % 3], 0.8, 0.8, [(Math.random() - 0.5) * 3, 0.6, 0], 1.4); break;
    }
  }

  say(who: Fighter, text: string, double = false) {
    // In a scene the words are at the bottom of the screen, where there is room for them.
    if (this.g.mode === "talk" && !this.g.special) return;
    const a = who as Actor;
    const w = this.words.find((q) => q.who === a && Boolean(q.double) === double && q.until > this.time) ?? this.words.find((q) => q.until <= this.time) ?? this.words[0];
    w.who = a;
    w.double = double;
    w.el.dir = "auto";
    w.until = Infinity;
    w.el.textContent = text;
    w.el.classList.toggle("fight-say--long", text.length > 34);
  }
  hush(who: Fighter) { for (const w of this.words) if (w.who === who) w.until = this.time + 0.2; }

  /* --- every frame ----------------------------------------------------------------------------------------- */

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.size = { w, h };
    const ratio = this.power.ratio(w, h);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.post.size(w, h, ratio, this.quality);
    this.mirror.size(w, h, ratio, this.scenery.air.mirror ? this.quality : 0);
    this.camera.aspect = w / h;
  }
  drawn = false;
  private gone = false;
  private async prepare() {
    const late = new Promise((ok) => setTimeout(ok, 6000));
    // Shown for a moment, so that they are built along with everything else.
    await Promise.race([this.ready.then(async () => { if (this.gone) return; for (const d of this.made) d.frame.visible = true; const w = warm(this.renderer, this.scene, this.camera); this.shy(); await w; }, () => undefined), late]);
    this.shy();
    this.drawn = true;
  }
  private shy() { const on = new Set(this.dolls.values()); for (const d of this.made) d.frame.visible = on.has(d); }

  /** Nearer the houses on anything raised, and never quite in line. */
  private depth(a: Actor) {
    if (a.climb) return a.climb.kind === "ladder" ? -0.02 : DECK + 0.35;
    if (a.pose === "stream") return -1.75;
    if (a.pose === "study" || a.pose === "sit") return 0;
    if (a.base > 0 && !a.leaving) return DECK + (a.team === "me" ? 0.15 : a.lane * 0.5);
    if (this.g.mode === "talk" && a.team !== "me") return a.lane * 0.8;
    // Somebody who is being hit is brought into line with whoever is hitting them.
    if (a.mate) return a.grab ? a.lane * 0.3 : a.mate.lane * 0.3;
    return a.lane;
  }

  private placeActors(dt: number) {
    const g = this.g, s = g.special;
    let acts: ReturnType<Supers["play"]> | null = null;
    if (s) acts = this.supers.play(s, this.doll(s.by).rig, this.doll(s.to).rig, this.time, dt, s.all.slice(1).map((a) => ({ rig: this.doll(a).rig, x: a.x, z: this.doll(a).z })));
    else this.supers.hide();
    this.rope.visible = false;
    this.camGear.visible = false;
    for (const a of g.all) {
      const d = this.doll(a), rig = d.rig, i = s ? s.all.indexOf(a) : -1;
      // Growing into it.
      d.size += (a.scale - d.size) * (1 - Math.exp(-dt * 7));
      const size = d.size + (a.grow > 0 ? sin((a.grow / 0.6) * PI) * 0.12 : 0);
      if (d.base !== a.base) { bodyOf(rig).shift((d.base - a.base) / size); d.base = a.base; }
      d.frame.position.y = d.base;
      d.frame.scale.setScalar(size);
      const act = s && acts ? (s.by === a ? acts.by : i > 0 ? acts.guests?.[i - 1] ?? acts.to : i === 0 ? acts.to : null) : null;
      const z = act ? (act.z ?? 0) - (i > 0 ? (i % 2 ? 0.75 : -0.45) : 0) : this.depth(a);
      d.z += (z - d.z) * (1 - Math.exp(-dt * (act ? 30 : a.climb ? 14 : 8)));
      const line = g.line?.key === a.key && g.mode === "talk";
      const talk = line || this.words.some((w) => w.who === a && !w.double && w.until > this.time);
      d.ph += abs(a.x - d.wasX) * (a.look === "mujahid" ? 3.4 : 4.4) / size;
      d.wasX = a.x;
      const zz = d.z / size;
      if (act && s) {
        const lying = act.pose === LYING, mood = act.mood ?? g.mood(a);
        // The hands of the one in front go on the desk. The others have no desk.
        applyPose(rig, poseFrom(act.pose), act.snap ?? 16, dt, { mood, time: this.time + max(0, i) * 0.7, talk: talk && mood !== "asleep", face: a.face, x: (a.x + (act.x ?? 0)) / size, y: (act.y ?? 0) / size, feel: 0.5, real: act.real, reach: (i > 0 && !acts?.guests) || size > 1.05 ? undefined : act.reach, z: zz, limp: lying ? 0.95 : (act.y ?? 0) > 0.3 && i >= 0 && s.id !== "jakho" ? 0.75 : 0 });
        d.limbOn = "";
      } else {
        const show = this.showOf(a, d);
        const { shift, reach } = a.climb || a.pose ? { shift: 0, reach: undefined } : this.warp(a, d, dt, size);
        const steady = Boolean(a.climb);
        applyPose(rig, show.pose, show.snap, dt, { mood: g.mood(a), time: this.time + a.n, talk, face: a.face, x: (a.x + (show.x ?? 0) + shift) / size, y: a.y / size, show, reach, z: zz + (show.z ?? 0), turn: steady ? AWAY * a.face : 0, feel: a.act ? 0.3 : 0.8 });
        this.follow(a, d, dt);
      }
      // Blinks for as long as nothing can touch him.
      rig.root.visible = !(a.team === "me" && a.safe > 0.5 && a.hp > 0 && !s && g.mode === "play" && sin(this.time * 34) > 0.35);
      if (a.out > 1.8 && a.look === "soldier") rig.root.visible = sin(this.time * 30) > 0;
      if (rig.vibe) {
        const lit = rig.look.aura ? a.mad || s?.by === a : !rig.look.gas;
        rig.vibe.group.visible = lit && a.down <= 0;
        for (const q of rig.glow) q.visible = lit;
        rig.vibe.tick(this.time, 0, rig.look.tall * SCALE);
      }
      this.air(a, d, dt, size);
      if (a.pose === "tied") { this.rope.visible = true; this.rope.position.set(a.x, a.base, d.z); this.rope.rotation.set(0.05, rig.root.rotation.y + PI, sin(this.time * 5) * 0.06); }
      if (a.key === "pleeboo" && a.team === "foe" && a.out <= 0 && !s) this.film(rig);
      if (d.gun) this.arm(a, d, dt);
    }
    if (s) this.supers.hold();
  }
  private showOf(a: Actor, d: Doll): Show {
    if (a.pose) return posed(a.pose, this.time);
    if (a.climb) return scaling(a, a.base + a.y);
    const free = !a.act && a.stun <= 0 && a.down <= 0 && !a.held && !a.grab && a.y <= 0.05 && a.prep <= 0 && !a.block;
    if (a.leaving && a.down > 0) return { pose: poseFrom({ aL: 2.4, aR: 2.2, oL: 1, oR: 1, lL: 0.8, lR: -0.4, kL: -0.8, kR: -0.6, pitch: 1.2 - this.time * 9 }), snap: 60, key: "flung", feet: "free" };
    if (free && this.g.mode === "talk" && abs(a.vx) <= 0.35 && a.look !== "mujahid" && a.look !== "soldier") {
      // Nobody holds a conversation with their fists up. Not all of it, anyway.
      const t = this.time * 1.6 + a.n, on = this.g.line?.key === a.key;
      return { pose: poseFrom({ aL: 0.12 + (on ? 0.55 + sin(t * 2.3) * 0.25 : 0), aR: 0.12 + (on ? 0.35 + sin(t * 1.9 + 1) * 0.3 : 0), oL: 0.12, oR: 0.12, eL: on ? 1.15 : 0.25, eR: on ? 1 + sin(t * 2.7) * 0.3 : 0.25, bow: 0.02 + sin(t * 0.8) * 0.02, nod: on ? sin(t * 3) * 0.06 : 0.02, spin: 0.15 }), snap: 9, key: `talk${on}`, feet: "plant" };
    }
    if (free && a.look === "mujahid") return ape(a, d.ph, this.time);
    if (free && a.look === "soldier") { const q = soldiering(a, d.ph); if (q) return q; }
    if (free && a.scale > 1.3) { const q = looming(a); if (q) return q; }
    return poseOf(a, FIGHTING, this.time);
  }
  /** What hangs about them. */
  private air(a: Actor, d: Doll, dt: number, size: number) {
    const h = a.base + a.y, R = Math.random;
    if (a.out > 0) return;
    if (a.hot > 0 && R() < dt * 30) this.puff(a.x + (R() - 0.5) * 0.7, h + 0.4 + R() * 1.6, d.z + 0.2, [0xff5a1f, 0xffc12e][Math.floor(R() * 2)], 0.4, 0.5, [0, 1.8, 0], -0.4);
    if (a.team === "me" && a.xp >= 100 && !this.g.special && this.g.mode === "play" && R() < dt * 22) this.burst(1, a.x + (R() - 0.5) * 0.9, h + 0.2, d.z + 0.2, [0xffd23f, 0xff8ae0], 2.2, 0.8);
    if (a.mad && R() < dt * 30) this.puff(a.x + (R() - 0.5) * 0.9, h + R() * 2, d.z - 0.1, [0x9a3dff, 0xc77dff, 0x5a1aff][Math.floor(R() * 3)], 0.6, 0.6, [0, 1.7, 0], 0.6);
    if (a.look === "mujahid" && a.team === "foe" && R() < dt * 2.4) this.puff(a.x - a.face * 0.4, h + 0.9, d.z, 0x6fbf2f, 0.22, 1.1, [-a.face * 0.3, 0.5, 0], 0.8);
    if (a.pose === "cry" && R() < dt * 16) this.burst(1, a.x + a.face * 0.25, h + 1.75, d.z + 0.25, [0x8ad8ff], 2, 0.5);
    const m = a.move;
    if (m?.k === "vape") {
      const head = headOf(d.rig, this.v), x = head.x + a.face * 0.24 * size, y = head.y + 0.04, z = head.z + 0.16;
      if (m.t < 1) { if (R() < dt * 26) this.puff(x + a.face * (0.4 + R()), y + (R() - 0.5) * 0.7, z, 0x7dffd9, 0.1, 0.3, [-a.face * 3, 0, 0], -0.2); }
      else if (m.t < 2.6) {
        const n = dt * 90;
        for (let i = 0; i < n; i += 1) if (R() < n - i) { const v = 7.5 + R() * 4; this.puff(x, y - 0.05, z, [0xf4f0ff, 0xdfe6f5, 0xffffff][i % 3], 0.3 + R() * 0.2, 0.85, [a.face * v, (1 - y) / 0.75 + (R() - 0.5) * 1.8, (R() - 0.4) * 1.6], 3); }
        this.shake = max(this.shake, 0.22);
      }
    }
  }
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  private hand(r: Rig, h: "handL" | "handR", out: THREE.Vector3) { return r.bones ? r.bones[h].getWorldPosition(out) : out.copy(r.root.position).setY(1.4); }
  private film(rig: Rig) {
    this.camGear.visible = true;
    this.hand(rig, "handL", this.camGear.position);
    this.camGear.position.y += 0.02;
    this.camGear.rotation.set(0, rig.root.rotation.y + PI, 0);
  }
  private arm(a: Actor, d: Doll, dt: number) {
    const gun = d.gun!, f = a.face;
    gun.visible = d.rig.bones !== null && d.rig.root.visible && a.out < 0.6 && !a.held && !(this.g.special?.id === "biryani" && this.g.special.all.includes(a));
    d.flash!.visible = a.shot < 0.07;
    if (!gun.visible) return;
    const R = this.hand(d.rig, "handR", this.v), L = this.hand(d.rig, "handL", this.w);
    gun.position.copy(R).lerp(L, 0.45);
    gun.position.y += 0.08;
    const aiming = a.brain.aim > 0 || a.shot < 0.35;
    if (a.pose === "salute") { gun.position.copy(L); gun.position.y += 0.35; L.y += 2; }
    else if (aiming) L.set(gun.position.x + f, gun.position.y + a.slope, gun.position.z);
    else L.y += 0.3;
    gun.lookAt(L);
    // The red dot that says: jump.
    if (a.brain.aim > 0.24 && Math.random() < dt * 40) this.burst(1, gun.position.x + f * 1.1, gun.position.y + 0.05, d.z + 0.1, [0xff2a2a], 0.6, 1.4);
    if (d.flash!.visible) { d.flash!.scale.setScalar(0.7 + Math.random() * 0.7); d.flash!.rotation.z = Math.random() * 6; }
  }

  private at2 = new THREE.Vector3();
  private to = new THREE.Vector3();
  /** Where a hand or a foot ought to end up, and how far to slide in so that it can. As in the ring, but for anybody and anybody. */
  private warp(f: Actor, d: Doll, dt: number, size: number): { shift: number; reach?: Drive["reach"] } {
    const v = f.mate ?? this.nearest(f), face = f.face, own = d.rig.bones, mark = d.mark;
    const body = v ? this.dolls.get(v)?.rig.bones : null;
    const aim = f.grab ? null : aimOf(f);
    let want = 0, reach: Drive["reach"];
    if (f.grab?.k === "fin" && own && body) {
      const fin = finOf(f.grab.look), t = f.grab.t;
      reach = [];
      for (const [a, b, spot] of fin.hold ?? []) {
        const w = smooth((t - a) / 0.12) * smooth((b - t) / 0.08);
        if (w <= 0) continue;
        const at = body[spot].getWorldPosition(new THREE.Vector3());
        if (spot === "head") at.y -= 0.1;
        const l = own.armL.getWorldPosition(this.at2).clone(), r = own.armR.getWorldPosition(this.at2);
        const across = l.sub(r).setY(0).normalize().multiplyScalar(spot === "head" ? 0.13 : 0.24);
        reach.push({ part: "handL", to: at.clone().add(across), w }, { part: "handR", to: at.clone().sub(across), w });
      }
      for (const [at, limb, spot] of fin.beats) {
        const w = limb ? smooth(1 - abs(t - at) / 0.1) : 0;
        if (!limb || w <= 0) continue;
        const to = body[spot].getWorldPosition(new THREE.Vector3());
        to.x -= Math.sign(to.x - f.x || 1) * (limb === "shinR" ? 0.3 : 0.2);
        reach = [...reach.filter((r) => r.part !== limb), { part: limb, to, w }];
      }
    }
    const gap = v ? (v.x - f.x) * face : 9;
    if (aim && aim.limbs.length && own && body && v && (f.landed || (gap > 0.1 && gap < 2.7 * f.scale && v.down <= 0))) {
      const w = aim.t < aim.from ? smooth(aim.t / (aim.from * 0.92)) : 1 - smooth((aim.t - aim.to) / ((aim.dur - aim.to) * 0.6));
      if (w > 0 || aim.more) {
        const limb = aim.limbs[0];
        if (!f.landed) {
          const y = this.at2;
          if (aim.low) {
            body.footL.getWorldPosition(mark); body.footR.getWorldPosition(y);
            const near = (y.x - mark.x) * face < 0 ? "R" : "L";
            body[`shin${near}`].getWorldPosition(mark);
            if (f.act === "low") mark.lerp(body[`foot${near}`].getWorldPosition(y), 0.72);
            mark.x -= face * 0.13;
          } else if (kicks(f.act) || limb.startsWith("shin") || (f.act === "sig" && limb.startsWith("fore"))) { body.hips.getWorldPosition(mark); body.chest.getWorldPosition(y); mark.lerp(y, 0.6); mark.x -= face * 0.25; }
          else { body.head.getWorldPosition(mark); mark.y += f.act === "upper" ? 0 : 0.08; mark.x -= face * 0.2; }
          if (limb.startsWith("shin")) mark.x -= face * 0.1;
          if (limb.startsWith("fore")) mark.x += face * 0.12;
        }
        const foot = limb.startsWith("foot") || limb.startsWith("shin"), side = limb.slice(-1) as "L" | "R";
        const root = own[`${foot ? "leg" : "arm"}${side}`].getWorldPosition(this.at2);
        const mid = own[`${foot ? "shin" : "fore"}${side}`], end = own[`${foot ? "foot" : "hand"}${side}`];
        const long = (mid.position.length() + (limb.startsWith("shin") || limb.startsWith("fore") ? 0 : end.position.length())) * SCALE * 0.96 * size;
        const high = clamp(mark.y - root.y, -long, long * (foot ? 0.72 : 0.8)), z = clamp(mark.z - root.z, -long * 0.6, long * 0.6);
        const span = Math.sqrt(max(0.02, long * long - high * high - z * z));
        want = clamp((mark.x - root.x) * face + d.shift - span, -0.35, 1.25) * (aim.more ? smooth(f.actT / (ATTACKS[f.act!].from * 0.92)) : w);
        const to = this.to.set(mark.x, root.y + high, root.z + z);
        reach = aim.limbs.map((part, k) => ({ part, to: aim.limbs.length > 1 ? to.clone().add(new THREE.Vector3(0, k ? 0 : -0.06, k ? 0.1 : -0.1)) : to.clone(), w }));
      }
    }
    d.shift += (want - d.shift) * (1 - Math.exp(-dt * (want ? 45 : 16)));
    // Their own, possibly much larger, metres.
    for (const r of reach ?? []) { r.to.y -= d.base; r.to.divideScalar(size); }
    return { shift: d.shift * face, reach };
  }
  private nearest(f: Actor): Actor | null {
    let best: Actor | null = null, far = 3 * f.scale;
    for (const v of this.g.all) { if (v === f || v.team === f.team || v.out > 0.5 || abs(v.base + v.y - f.base - f.y) > 2) continue; const q = (v.x - f.x) * f.face; if (q > 0 && q < far) { far = q; best = v; } }
    return best ?? f.target;
  }
  private follow(f: Actor, d: Doll, dt: number) {
    const limb = aimOf(f)?.limbs[0], b = d.rig.bones;
    if (!limb || !b) { d.limbOn = ""; return; }
    if (dt <= 0) return;
    const key = `${f.acts}${limb}`, p = b[limb].getWorldPosition(this.at2);
    if (d.limbOn === key) d.limbV.lerp(p.clone().sub(d.limbAt).multiplyScalar(1 / dt), 0.5);
    else d.limbV.set(f.face * 3, 0, 0);
    d.limbOn = key;
    d.limbAt.copy(p);
  }

  private catPh = 0;
  private placeThings(dt: number) {
    const g = this.g, l = g.lulu, c = this.cat;
    if (!g.special || g.special.id !== "lulu") {
      c.root.visible = l.on;
      if (l.on) {
        const going = l.to !== null;
        this.catPh += dt * (l.fast ? 17 : 8);
        c.root.position.set(l.x, 0, g.n === LEVELS.length - 1 ? 0.5 : 0.45);
        c.root.rotation.set(0, l.face === 1 ? -0.35 : PI + 0.35, 0);
        // Licks a paw. Has no idea what all the fuss was about.
        const lick = l.sit && !going && g.line?.key !== "lulu";
        c.pose(this.time, { ph: this.catPh, run: going ? (l.fast ? 1 : 0.5) : 0, sit: l.sit && !going ? 1 : 0, open: g.line?.key === "lulu" && sin(this.time * 13) > -0.2, nod: lick ? 0.25 + sin(this.time * 6) * 0.22 : 0, look: lick ? 0.3 : 0 });
      }
    }
    this.pools.halo.begin();
    for (const k of Object.keys(this.drops) as DropId[]) this.drops[k].begin();
    if (!g.special) for (const d of g.loot) {
      if (abs(d.x - this.cam.x) > 16) continue;
      const y = d.y + 0.85 + sin(this.time * 3 + d.id) * 0.08, z = d.y > 0.5 && !d.fell ? DECK + 0.25 : 0.1;
      this.drops[d.kind].put(d.x, y, z, 1.15, 0.25, this.time * 1.3 + d.id, 0);
      this.pools.halo.put(d.x, d.y + 0.02, z, 1 + sin(this.time * 6) * 0.08, 0, 0, 0, HALO[d.kind]);
    }
    this.pools.halo.end();
    for (const k of Object.keys(this.drops) as DropId[]) this.drops[k].end();
    const s = this.pools.shot;
    s.begin();
    for (const q of g.shots) s.put(q.x, q.y, 0.1, 1, 0, q.vx < 0 ? PI : 0, Math.atan2(q.vy, abs(q.vx)));
    s.end();
    // Everybody who has to sit through it gets something to sit on, until it is pulled away.
    const c2 = this.pools.chair, sp = g.special;
    c2.begin();
    if (sp?.id === "saddy" && sp.t > 0.72 && sp.t < 8.62) sp.all.forEach((a, i) => { if (i) c2.put(a.x, a.base + (1 - smooth((sp.t - 0.72) / 0.2)) * 2, this.zOf(a), a.scale, 0, a.face === 1 ? -0.42 : PI + 0.42, 0); });
    c2.end();
    const w = this.pools.wave;
    w.begin();
    for (const q of g.shocks) w.put(q.x, q.y + 0.12, 0, q.r, PI / 2, 0, 0, this.tint.set(0xffd070).multiplyScalar(1 - q.r / 7.5));
    w.end();
    for (const q of g.shocks) if (Math.random() < dt * 40) for (const e of [-1, 1]) this.puff(q.x + e * q.r, q.y + 0.15, 0.2, this.scenery.air.dust, 0.5, 0.5, [e * 2, 1.2, 0]);
    for (const q of g.gases) if (Math.random() < dt * 26) this.puff(q.x + (Math.random() - 0.5) * q.r * 1.7, q.y + (Math.random() - 0.5) * 1.3, 0.2 + Math.random() * 0.3, [0x5cc22e, 0x86cc2c, 0x4a9a20, 0x9adf3a][Math.floor(Math.random() * 4)], 0.55, 1.1, [0, 0.3, 0], 0.9);
  }
  private tint = new THREE.Color();

  private placeBits(dt: number) {
    const fly = (list: Bit[], pool: Pool, show: (b: Bit, p: number) => void) => {
      pool.begin();
      for (let i = list.length - 1; i >= 0; i -= 1) if ((list[i].age += dt) >= list[i].life) list.splice(i, 1);
      for (const b of list) { b.vy -= b.fall * dt; b.x += b.vx * dt; b.y = max(0.05, b.y + b.vy * dt); b.z += b.vz * dt; show(b, b.age / b.life); }
      pool.end();
    };
    fly(this.bits, this.pools.bit, (b, p) => this.pools.bit.put(b.x, b.y, b.z, b.s * (1 - p * p), b.age * b.spin, b.age * b.spin * 0.7, 0, b.c));
    fly(this.stars, this.pools.star, (b, p) => this.pools.star.put(b.x, b.y, b.z, b.s * (1 - p ** 3), sin(b.age * b.spin) * 0.6, b.age * b.spin, b.age * b.spin * 0.5, b.c));
    fly(this.puffs, this.pools.puff, (b, p) => this.pools.puff.put(b.x, b.y, b.z, max(0.01, (b.s + b.grow * b.age) * min(1, p * 6) * (1 - p * p)), 0, 0, b.age * b.spin, b.c));
    const r = this.pools.ring;
    r.begin();
    this.rings = this.rings.filter((q) => (q.age += dt) < 0.45);
    for (const q of this.rings) { const p = q.age / 0.45, s = q.size * (0.12 + 0.55 * (1 - (1 - p) ** 3)); r.put(q.x, q.y, q.z, s, q.flat ? PI / 2 : 0, 0, 0, this.tint.copy(q.c).multiplyScalar(1 - p)); }
    r.end();
  }

  private moveCamera(dt: number) {
    const g = this.g, me = g.me, c = this.cam, s = g.special, wide = this.size.w / this.size.h;
    const tallOf = (f: Actor) => castOf(f.look).tall * SCALE * f.scale;
    let x: number, y: number, ly: number, d: number, side = 0, k = 4.5;
    /** Half of what can be seen across, at arm's length from the action. */
    const half = (dist: number) => dist * 0.325 * wide;
    if (s && s.t < FLASH && !s.show) { x = s.by.x; ly = tallOf(s.by) * 0.86; y = ly - 0.12; d = 2.7 - s.t * 0.5; side = s.by.face * 0.7; k = 16; }
    else if (s) {
      d = s.all.length > 2 ? 9.5 + max(0, s.all.length - 6) * 0.7 : s.id === "moses" || s.id === "assel" || s.id === "bus" ? 8.3 : s.id === "time" ? 7.2 : 6.2;
      x = s.at + (s.all.length > 2 ? s.by.face * 1.6 : 0); ly = s.id === "time" ? 1.9 : 1.5; y = 1.8; side = sin(s.t * 0.5) * 0.8; k = 7;
      const hits = superOf(s.id).hits;
      if (!s.show && s.t > hits[hits.length - 1][0]) { d = 5.4; x = s.at + s.by.face * 0.9; ly = 1.3; }
    } else if (g.mode === "talk") {
      const q = g.cam;
      const who = q?.who ? (q.who === "lulu" ? null : g.who(q.who)) : null;
      const say = g.line ? g.who(g.line.key) : null;
      d = (q?.d ?? 6.8) * (who ? 1.05 : 1.16);
      // A phone held sideways is short: further back, so that nobody is cut in half.
      if (!who) d = max(d, 5.2);
      if (who) { x = who.x + who.face * 0.35; ly = who.base + (who.down > 0 || who.pose === "dead" ? 0.5 : tallOf(who) * 0.74); y = ly + 0.1; side = who.face * 0.5; }
      else { x = q?.x ?? (say && say !== me && abs(say.x - me.x) < 12 ? (say.x + me.x) / 2 : me.x + me.face * 1.2); ly = (q?.y ?? 1.15) + (q ? 0 : me.base * 0.8); y = ly + 0.45;
        // Whoever is speaking is always in the picture.
        if (say && abs(say.x - x) > half(d) * 0.78) x = say.x - Math.sign(say.x - x) * half(d) * 0.55;
      }
      // The words take up the bottom of the screen, so everybody is moved up out of their way.
      ly -= d * 0.08; y -= d * 0.035;
      k = who ? 5 : 3.2;
    } else {
      const near = g.foes().filter((f) => abs(f.x - me.x) < 13 && (f.look !== "soldier" || abs(f.x - me.x) < 9));
      let lo = me.x - 2, hi = me.x + 2, top = me.base + me.y;
      for (const f of near) { lo = min(lo, f.x - f.scale); hi = max(hi, f.x + f.scale); top = max(top, f.base + (f.scale > 1.3 ? 1.6 : 0)); }
      d = clamp((hi - lo + 2.4) / (0.65 * wide), 8.4, near.length ? 12.6 : 9.2) + top * 0.18;
      const mine = g.goal ? 0.85 : 0.5;
      // A little to the right of the action: that side of the screen is under a thumb.
      x = (near.length ? (lo + hi) / 2 * (1 - mine) + me.x * mine + (g.goal ? 1 : 0) : me.x + me.face * 1.2 + (g.goal ? 0.9 : 0)) + half(d) * 0.13;
      x = clamp(x, me.x - half(d) * 0.7, me.x + half(d) * 0.7);
      // Never past the end of the world, which is made of nothing.
      x = clamp(x, half(d) * 0.55 - 2, g.level.long + 6 - half(d) * 0.4);
      ly = 1.75 + (me.base + max(0, me.y - 1.5)) * 0.72; y = ly + 0.75;
      if (me.hp <= 0) { d = 6; x = me.x; ly = me.base + 0.9; y = ly + 0.5; }
      if (g.mode === "clear" || g.mode === "over") d = min(d, 7);
    }
    if (!c.ready) { k = 1000; c.ready = true; }
    const e = 1 - Math.exp(-dt * k);
    c.x += (x + side - c.x) * e; c.y += (y - c.y) * e; c.z += (d - c.z) * e;
    c.lx += (x - c.lx) * e; c.ly += (ly - c.ly) * e;
    this.shake = max(0, this.shake - dt * 2.6);
    const q = this.shake * this.shake * 0.14, cam = this.camera;
    cam.fov = 36;
    cam.position.set(c.x + sin(this.time * 61) * q, max(0.35, c.y + sin(this.time * 73) * q), c.z);
    cam.lookAt(c.lx + sin(this.time * 47) * q * 0.6, c.ly + sin(this.time * 53) * q * 0.6, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.scenery.sky.position.copy(cam.position);
    const [, , at] = this.scenery.air.light;
    // In steps, or the edges of every shadow crawl.
    const lx = Math.round(c.lx * 2) / 2;
    this.light.position.set(lx + at[0], at[1], at[2]);
    this.light.target.position.set(lx, 0.5, -0.5);
    this.key.position.set(c.lx + 2.5, 5, 9);
    this.key.target.position.set(c.lx, 1, 0);
  }

  private placeWords() {
    const { w, h } = this.size, g = this.g;
    for (const q of this.words) {
      const on = q.who && q.until > this.time && this.dolls.has(q.who);
      q.el.style.display = on ? "" : "none";
      if (!on) continue;
      const p = (g.special?.by === q.who && this.supers.head(Boolean(q.double), this.v)) || headOf(this.doll(q.who!).rig, this.v);
      p.y += 0.5;
      p.project(this.camera);
      const half = min(q.el.offsetWidth / 2 + 8, w / 2);
      q.el.style.transform = `translate(${clamp((p.x * 0.5 + 0.5) * w, half, w - half).toFixed(0)}px,${clamp((-p.y * 0.5 + 0.5) * h, 70 + q.el.offsetHeight * 0.4, h - 90).toFixed(0)}px) translate(-50%,-100%)`;
    }
    const list = g.mode === "play" && !g.special ? g.all.filter((a) => a.team === "foe" && a.hp > 0 && a.hp < a.max && !a.mad) : [];
    this.bars.forEach((b, i) => {
      const a = list[i];
      b.el.style.display = a ? "" : "none";
      if (!a) return;
      const p = headOf(this.doll(a).rig, this.v);
      p.y += 0.36 * a.scale;
      p.project(this.camera);
      b.el.style.transform = `translate(${((p.x * 0.5 + 0.5) * w).toFixed(0)}px,${((-p.y * 0.5 + 0.5) * h).toFixed(0)}px) translate(-50%,-50%)`;
      b.fill.style.width = `${(a.hp / a.max) * 100}%`;
    });
  }

  frame(real: number) {
    const g = this.g;
    if (this.drawn && this.power.tick(real)) {
      this.renderer.shadowMap.autoUpdate = this.quality > 0;
      this.light.shadow.intensity = this.quality > 0 ? 1 : 0;
      this.resize();
    }
    this.time += real;
    const dt = g.hold > 0 ? real * 0.06 : real * g.slow;
    this.tidy();
    this.placeActors(dt);
    this.placeThings(real);
    this.placeBits(dt);
    this.moveCamera(real);
    this.placeWords();
    this.scenery.tick(this.time, real, this.cam.lx, g, this.quality);
    const u = this.post.grade.uniforms, near = (a: number, b: number, k: number) => a + (b - a) * min(1, real * k);
    this.flash = max(0, this.flash - real * 1.8);
    u.time.value = this.time;
    u.rush.value = near(u.rush.value as number, this.flash * 0.8, 14);
    u.danger.value = near(u.danger.value as number, g.mode === "play" && g.me.hp < 25 ? 0.55 : 0, 4);
    u.grey.value = near(u.grey.value as number, g.mode === "over" ? 0.8 : g.special?.id === "dread" ? 0.6 : 0, 3);
    this.mirror.uniforms.uTime.value = this.time;
    if (!this.drawn) return;
    this.mirror.draw(this.renderer, this.scene, this.camera, this.light, [...this.scenery.flat, this.pools.puff.mesh, ...[...this.dolls.values()].flatMap((d) => (d.rig.vibe ? [d.rig.vibe.group] : []))]);
    this.post.render(real, this.time);
  }

  dispose() {
    this.gone = true;
    this.off();
    this.words.forEach((w) => w.el.remove());
    this.bars.forEach((b) => b.el.remove());
    this.trash.forEach((t) => t.dispose());
    this.scene.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
    this.paint.dispose();
    this.post.dispose();
    this.mirror.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    bend.value.set(0, 0.0006);
  }
}
