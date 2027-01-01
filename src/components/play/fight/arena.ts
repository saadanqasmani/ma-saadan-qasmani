import * as THREE from "three";
import { ATTACKS, DROP_STAYS, kicks, ENTRANCE, FLASH, superOf, type AttackId, type DropId } from "@/lib/play/fight/rules";
import { castOf, SCALE } from "@/lib/play/race/cast";
import type { Mood } from "@/lib/play/race/moods";
import { bend, cobbles, garlandShape, houseShape, makePaint, Shape, skylineShape } from "../race/models";
import { bodyOf, hang, type Drive } from "../race/motion";
import { buildRig, moveBody, setPose, type Rig } from "../race/people";
import { Mirror, Post, wet } from "../race/post";
import { FEEL, Pool, SKY } from "../race/world";
import { GRAVITY, WALL, type Engine, type Fighter, type FightEvent } from "./engine";
import { BigTop, BOX, GLOW } from "./bigtop";
import { finOf } from "./finishers";
import { aimOf, applyPose, headOf, LYING, poseFrom, poseOf, wallShow } from "./poses";
import { Pace, warm } from "../race/power";
import { Supers, type Act, type Fx } from "./supers";
import { colorOf } from "../ui";

/*
 * A tea terrace over the Bosphorus at sundown: wet cobbles, water behind,
 * lanterns above, and whoever is not fighting leaning on the railing. The
 * camera keeps both of them in the picture and steps in when it matters.
 * Two against two happens somewhere else altogether: see bigtop.ts.
 */

/** Somebody at the railing, watching. */
export type Fan = { id: string; look: string; name: string | null; /** Whoever is holding this phone. */ me?: boolean };
type Seat = Fan & { rig: Rig; x: number; z: number; tag: HTMLDivElement; /** Until when they are making a point. */ loud: number };

type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; life: number; age: number; c: THREE.Color; grow: number; spin: number; fall: number };
type Ring = { x: number; y: number; z: number; size: number; age: number; c: THREE.Color; flat: boolean };
type Words = { el: HTMLDivElement; who: Fighter | Seat | null; until: number; double?: boolean };

const { sin, abs, min, max, PI } = Math;
const clamp = (x: number, lo: number, hi: number) => max(lo, min(hi, x));
const smooth = (x: number) => { const v = clamp(x, 0, 1); return v * v * (3 - 2 * v); };

/** When a special leaves the wide shot for the victim's face. */
/** From, to, on whom, how far up them the camera looks, and from how far away. */
const CLOSE: Record<string, [number, number, "by" | "to", number, number?][]> = {
  nada: [[2.35, 4.2, "to", 0.78]], time: [[1.05, 6.95, "by", 0.68, 5.6], [6.95, 8.75, "by", 0.98, 5.6]], jakho: [[1.05, 4.2, "by", 0.66, 4.3]],
  pleeboo: [[1.05, 3.5, "by", 0.8], [5.4, 6.9, "to", 0.74]], mujahid: [[2.2, 3.1, "to", 0.78]], aasiya: [[2.4, 3.3, "to", 0.78]],
  saddy: [[4.9, 6.1, "to", 0.62], [7.3, 8.45, "to", 0.6]],
  dread: [[1.45, 3.1, "by", 0.78], [6.6, 8.1, "to", 0.74], [9.4, 11.4, "to", 0.42]],
  lulu: [[2.95, 4.75, "to", 0.76], [6.05, 7.8, "by", 0.52, 4.3]],
  bus: [[5.15, 5.75, "to", 0.72]], ban: [[1.05, 2.9, "by", 0.86, 4.2]], gift: [[2.1, 3.1, "to", 0.62, 4.2]], rewind: [[3.55, 4, "to", 0.76]],
  cook: [[1.05, 2, "by", 0.8, 4], [4.4, 6.2, "to", 0.76]], crack: [[1.05, 2.5, "by", 0.78, 3.6], [3.6, 5, "by", 0.4, 4.2]], pins: [[2.9, 4, "to", 0.5, 4.2]], beau: [[3, 4.4, "to", 0.8, 4.2], [5.55, 6.7, "to", 0.8, 4.2]], basim: [[1.05, 2.45, "by", 0.7, 4], [2.45, 3.3, "to", 0.78]], smoke: [[1.05, 3.55, "by", 0.84, 3], [4.1, 5.1, "to", 0.86, 2.8]],
  biryani: [[1.05, 2.5, "by", 0.64], [4.25, 5.65, "to", 0.68]],
};

const WATER = {
  vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }",
  fragmentShader: `
    varying vec3 vW; uniform float uTime, uMirrorOn; uniform sampler2D uMirror; uniform vec2 uMirrorRes;
    float h(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    float wave(vec2 p){ return n(p*.55+vec2(uTime*.35,uTime*.2))*.6 + n(p*1.4-vec2(uTime*.5,-uTime*.3))*.3 + n(p*3.6+uTime*.7)*.12; }
    void main(){
      vec3 V = normalize(cameraPosition - vW); float far = length(cameraPosition - vW);
      float e = .12 + far*.004, w = wave(vW.xz), calm = 1./(1.+far*.03);
      vec3 N = normalize(vec3((w-wave(vW.xz+vec2(e,0.)))/e*.55*calm, 1., (w-wave(vW.xz+vec2(0.,e)))/e*.55*calm));
      float f = .04 + .96*pow(1.-max(dot(N,V),0.),5.);
      vec3 R = reflect(-V, N); R.y = abs(R.y);
      vec3 sky = mix(vec3(1.,.42,.17), vec3(.62,.16,.36), smoothstep(.0,.2,R.y)); sky = mix(sky, vec3(.13,.05,.3), smoothstep(.15,.6,R.y));
      vec3 c = mix(vec3(.012,.05,.085), sky, clamp(f*1.15+.12,0.,1.));
      if (uMirrorOn > .5) { vec3 m = texture2D(uMirror, gl_FragCoord.xy/uMirrorRes + N.xz*.05).rgb; if (m.r >= 0. && m.g >= 0. && m.b >= 0.) c = mix(c, min(m, vec3(2.5)), .55*clamp(f+.25,0.,1.)); }
      vec3 S = normalize(vec3(-.24,.09,-1.)); float s = max(dot(R,S),0.);
      c += vec3(1.,.5,.24)*(pow(s,320.)*1.1 + pow(s,30.)*.1);
      // Lit from inside near the wall, where it is shallow.
      c += vec3(.0,.16,.15)*exp(-max(0.,-vW.z-3.5)*.22)*(.5+w);
      gl_FragColor = vec4(mix(c*.8, vec3(.4,.14,.22), smoothstep(60.,260.,far)*.75), 1.);
    }`,
};

/** The race's sky an hour later, so that whoever is in front of it is the brightest thing on the screen. */
const DUSK = SKY.fragmentShader.replace(/\}\s*$/, "gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.6)) * vec3(.5,.42,.62); }");

/** How far behind the ring the bench is, and what standing there looks like before the bell. */
const BACK = 1.7;
/** Along the railing, best places first. */
const PLACES = [-3.7, 3.7, -1.6, 1.6, -5.6, 5.6];
const REST = { stage: "ready", st: 0 };

export class Arena {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(36, 2, 0.1, 700);
  private post: Post;
  private mirror = new Mirror();
  private sun: THREE.DirectionalLight;
  private key: THREE.DirectionalLight;
  private sky: THREE.Mesh;
  private floor?: THREE.Mesh;
  private water?: THREE.Mesh;
  private tent?: BigTop;
  private paint = makePaint();
  /** One each: the two in the ring, and with two a side their partners after them. */
  private rigs: Rig[];
  private crowd: Seat[] = [];
  private supers: Supers;
  private pools: Record<string, Pool> = {};
  private drops = {} as Record<DropId, Pool>;
  private bits: Bit[] = [];
  private stars: Bit[] = [];
  private puffs: Bit[] = [];
  private rings: Ring[] = [];
  private words: Words[] = [];
  private trash: { dispose(): void }[] = [];
  private cam = { x: 0, y: 1.6, z: 9, lx: 0, ly: 1.3, lz: 0, fov: 36, ready: false };
  private shake = 0;
  private flash = 0;
  private cheer = 0;
  private time = 0;
  private power = new Pace();
  private get quality() { return this.power.quality; }
  private size = { w: 1, h: 1 };
  private shift = [0, 0];
  private off: () => void;
  /** Resolves when both of them are dressed. */
  readonly ready: Promise<unknown>;

  constructor(private canvas: HTMLCanvasElement, private labels: HTMLElement, private g: Engine, watching: Fan[]) {
    // No hill here.
    bend.value.set(0, 0);
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
    this.renderer = r;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = g.tag ? new THREE.Fog(0x1c0a34, 14, 60) : new THREE.Fog(0x8c4468, 40, 330);

    const skyMat = new THREE.ShaderMaterial({ ...(g.tag ? GLOW : { ...SKY, fragmentShader: DUSK }), uniforms: { time: { value: 0 } }, side: THREE.BackSide, depthWrite: false, fog: false });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), skyMat);
    this.sky.frustumCulled = false;
    const skyScene = new THREE.Scene();
    skyScene.add(this.sky);
    const pm = new THREE.PMREMGenerator(r);
    const env = pm.fromScene(skyScene, 0.02, 0.1, 1000);
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = g.tag ? 0.65 : 1;
    this.trash.push(env, pm, skyMat, this.sky.geometry);
    if (!g.tag) this.scene.add(this.sky);

    this.scene.add(g.tag ? new THREE.HemisphereLight(0x9a8cff, 0x3a2a6a, 0.8) : new THREE.HemisphereLight(0xcdbcff, 0x8a5340, 1.1));
    // The stage light: warm, from over the audience's shoulder.
    this.key = new THREE.DirectionalLight(g.tag ? 0xfff2e4 : 0xfff0e2, g.tag ? 3.2 : 3.6);
    this.key.position.set(2.5, 5, 9);
    this.scene.add(this.key);
    this.sun = g.tag ? new THREE.DirectionalLight(0xe6e0ff, 2.2) : new THREE.DirectionalLight(0xff9a55, 3);
    if (g.tag) this.sun.position.set(2, 14, 3); else this.sun.position.set(-6, 9, -13);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.quality > 1 ? 2048 : 1024);
    if (this.quality === 0) this.sun.castShadow = false;
    this.sun.shadow.radius = 3.6;
    const sc = this.sun.shadow.camera;
    sc.left = -11; sc.right = 11; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    if (g.tag) this.trash.push((this.tent = new BigTop(this.scene, this.paint)));
    else this.build();
    this.pool();

    const everybody = g.teams.flatMap((q) => q).sort((p, q) => (p.slot ?? 0) - (q.slot ?? 0) || p.seat - q.seat);
    this.rigs = everybody.map((f) => buildRig(castOf(f.look), { fine: true }));
    this.rigs.forEach((q) => { this.scene.add(q.root); this.trash.push(q); });
    this.audience(watching);

    const fx: Fx = {
      puff: (x, y, z, c, s, life, v = [0, 0.5, 0], grow = 1.2) => this.puff(x, y, z, c, s, life, v, grow),
      spark: (x, y, z, c, n, speed = 5, size = 1) => this.burst(n, x, y, z, size < 1 ? [c] : [c, 0xffffff], speed, size),
      star: (x, y, z, vx, vy, s = 1) => { if (this.stars.length < 150) this.stars.push({ x, y, z, vx, vy, vz: (Math.random() - 0.3) * 2, s: 0.12 * s * (0.7 + Math.random() * 0.7), life: 1.1 + Math.random() * 0.6, age: 0, c: new THREE.Color([0xffd45a, 0xfff3c0, 0xffb0e0][Math.floor(Math.random() * 3)]), grow: 0, spin: 4 + Math.random() * 8, fall: 9 }); },
      ring: (x, y, z, c, size) => this.ring(x, y, z, c, size),
      shake: (k) => { this.shake = max(this.shake, k); },
    };
    this.supers = new Supers(this.scene, this.paint, everybody.map((f) => f.look), fx);
    this.trash.push(this.supers);
    this.ready = Promise.all([...this.rigs.map((q) => q.ready), this.supers.ready]);

    for (let i = 0; i < 6; i += 1) {
      const el = document.createElement("div");
      el.className = "race-say fight-say";
      el.style.display = "none";
      labels.append(el);
      this.words.push({ el, who: null, until: 0 });
    }

    // The same face twice: each wears a name, or nobody knows which one they are.
    for (const f of everybody) {
      if (everybody.filter((q) => q.look === f.look).length < 2) continue;
      const el = document.createElement("div");
      el.className = "race-tag fight-tag";
      el.textContent = f === g.pal ? "Player 2" : f.mine ? (g.pal ? "Player 1" : "You") : f.cpu ? "Computer" : f.name;
      el.style.borderColor = el.style.color = colorOf(f.color);
      el.style.display = "none";
      labels.append(el);
      this.tags.push({ el, f });
    }

    this.post = new Post(r, this.scene, this.camera, new THREE.Vector3(-0.24, 0.07, -1), FEEL);
    this.post.shafts = g.tag ? 0 : 0.05;
    this.post.mood.fog.value = g.tag ? 0 : 0.004;
    this.off = g.on((e) => this.react(e));
    this.resize();
    void this.prepare(this.ready);
  }

  /** Whoever is watching, at the railing. Called again whenever somebody comes, goes or changes their mind. */
  audience(watching: Fan[]) {
    const mine = watching.findIndex((w) => w.me);
    // Room for six, and always for whoever is holding the phone.
    const want = mine > 5 ? [...watching.slice(0, 5), watching[mine]] : watching.slice(0, 6);
    this.crowd = this.crowd.filter((c) => {
      if (want.some((w) => w.id === c.id && w.look === c.look)) return true;
      this.scene.remove(c.rig.root);
      c.rig.dispose();
      c.tag.remove();
      for (const w of this.words) if (w.who === c) { w.who = null; w.until = 0; }
      return false;
    });
    for (const w of want) {
      if (this.crowd.some((c) => c.id === w.id)) continue;
      const x = PLACES.find((p) => !this.crowd.some((c) => c.x === p))!;
      const rig = buildRig(castOf(w.look));
      this.scene.add(rig.root);
      const tag = document.createElement("div");
      tag.className = `race-tag fight-tag fight-tag--fan ${w.me ? "fight-tag--me" : ""}`;
      tag.textContent = `👁 ${w.me ? "You" : w.name ?? castOf(w.look).name}`;
      tag.style.display = "none";
      this.labels.append(tag);
      this.crowd.push({ ...w, rig, x, z: this.g.tag ? BOX.z : -2.75 - abs(x % 1) * 0.12, tag, loud: 0 });
    }
  }

  /** Something from the railing. It never gets in the way of what the fighters have to say. */
  remark(id: string, text: string) {
    const c = this.crowd.find((q) => q.id === id);
    if (!c) return false;
    const w = this.words.find((q) => q.who === c) ?? this.words.slice(2).find((q) => q.until <= this.time);
    if (!w) return false;
    w.who = c;
    w.double = false;
    w.el.dir = "auto";
    w.until = this.time + 1.7 + text.length * 0.05;
    c.loud = w.until;
    w.el.textContent = text;
    w.el.classList.add("fight-say--fan");
    w.el.classList.toggle("fight-say--long", text.length > 28);
    return true;
  }

  /* --- the place ----------------------------------------------------------------------------- */

  private add(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = false) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = shadow;
    this.trash.push(geo);
    this.scene.add(m);
    return m;
  }

  private build() {
    const tex = cobbles();
    this.trash.push(tex.map, tex.normal, tex.rough);
    for (const t of [tex.map, tex.normal, tex.rough]) t.repeat.set(4.2, 1.4);
    const stone = new THREE.MeshStandardMaterial({ map: tex.map, normalMap: tex.normal, roughnessMap: tex.rough, color: 0xd9b7a4, roughness: 0.95, normalScale: new THREE.Vector2(1, 1), envMapIntensity: 1.4 });
    stone.onBeforeCompile = (s) => wet(s, this.mirror, "smoothstep(1.2,-3.2,vWp.z)*.34");
    this.trash.push(stone);
    const geo = new THREE.PlaneGeometry(30, 10);
    geo.rotateX(-PI / 2);
    this.floor = this.add(geo, stone, 0, 0, 1.7);
    this.floor.receiveShadow = true;

    const wmat = new THREE.ShaderMaterial({ ...WATER, uniforms: this.mirror.uniforms });
    this.trash.push(wmat);
    const wgeo = new THREE.PlaneGeometry(900, 420);
    wgeo.rotateX(-PI / 2);
    this.water = this.add(wgeo, wmat, 0, -1.3, -213.4);

    const far = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    this.trash.push(far);
    this.add(skylineShape(), far, 14, -6, -235).frustumCulled = false;

    // The railing, the wall under it, and lamps on every other post.
    const s = new Shape();
    s.box(30, 1.4, 0.5, 0, -0.68, -3.55, 0x8a6f62, { r: 0.04 }).box(30, 0.14, 0.62, 0, 0.07, -3.5, 0xd8c0a0, { r: 0.04 });
    s.cyl(0.05, 0.05, 30, 0, 1.12, -3.5, 0x2a2230, { rz: PI / 2, glow: -0.7 }).cyl(0.03, 0.03, 30, 0, 0.62, -3.5, 0x2a2230, { rz: PI / 2, glow: -0.7 });
    for (let i = -6; i <= 6; i += 1) {
      const x = i * 2.4;
      s.cyl(0.055, 0.075, 1.15, x, 0.6, -3.5, 0x2a2230, { glow: -0.7 }).ball(0.09, x, 1.2, -3.5, 0xc99a3a, { glow: -0.9 });
      for (let k = 1; k < 6; k += 1) s.cyl(0.018, 0.018, 0.95, x + k * 0.4, 0.62, -3.5, 0x2a2230, { seg: 6, glow: -0.7 });
      if (i % 3 === 0 && i) s.cyl(0.05, 0.07, 3.2, x, 1.7, -3.5, 0x2a2230, { glow: -0.7 }).ball(0.24, x, 3.45, -3.5, 0xffc56b, { glow: 2.6 }).cyl(0.05, 0.26, 0.16, x, 3.72, -3.5, 0x2a2230, { glow: -0.8 });
    }
    // Tea tables, pushed out of the way for the evening.
    for (const [x, z] of [[-8.6, -2], [8.8, -1.8], [-9.4, 1.6], [9.6, 1.4]]) {
      s.cyl(0.55, 0.55, 0.05, x, 0.82, z, 0xb3713a, { seg: 24 }).cyl(0.04, 0.05, 0.8, x, 0.4, z, 0x2a2230).cyl(0.3, 0.34, 0.05, x, 0.03, z, 0x2a2230);
      s.cyl(0.05, 0.035, 0.11, x + 0.2, 0.9, z, 0xb3401a, { glow: 0.35, seg: 10 }).cyl(0.09, 0.09, 0.015, x + 0.2, 0.85, z, 0xffffff, { seg: 14 });
      s.box(0.42, 0.06, 0.42, x + 0.9, 0.5, z + 0.2, 0xc23b3b).box(0.05, 0.5, 0.05, x + 0.75, 0.25, z + 0.05, 0x5a2c14).box(0.05, 0.5, 0.05, x + 1.05, 0.25, z + 0.35, 0x5a2c14);
    }
    this.add(s.done(), this.paint, 0, 0, 0, true);
    // Houses close the terrace on both sides; lanterns hang across it.
    [[-15.4, 0.6, 1.15, 1], [15.4, 0.6, -1.15, 4], [-22, -4, 0.7, 6], [22, -4, -0.7, 3]].forEach(([x, z, ry, seed]) => {
      const m = this.add(houseShape(seed), this.paint, x, 0, z, true);
      m.rotation.y = ry;
    });
    [-7, 0, 7].forEach((x, i) => { const m = this.add(garlandShape(i), this.paint, x, -0.6, -2.9); m.scale.set(0.86, 0.9, 0.86); });
    // A ferry, going about its business.
    const f = new Shape(false);
    f.box(16, 2, 4, 0, 1, 0, 0xf2efe6, { r: 0 }).box(12, 2, 3.4, -0.5, 3, 0, 0xffffff, { r: 0 }).box(7, 1.4, 2.8, -0.5, 4.6, 0, 0xf2efe6, { r: 0 }).cyl(0.7, 0.8, 3, -2, 6.4, 0, 0xffb52e).cyl(0.72, 0.72, 0.6, -2, 7.4, 0, 0x1a1a22).box(16.2, 0.5, 4.1, 0, 0.6, 0, 0x1c5f8f, { r: 0 });
    for (let i = 0; i < 12; i += 1) f.box(0.6, 0.7, 0.1, -6 + i * 1, 3.1, 1.75, 0xffd48a, { r: 0, glow: 1.7 });
    this.ferry = this.add(f.done(), this.paint, -60, -1.3, -86);
  }
  private ferry?: THREE.Mesh;

  private pool() {
    const mk = (n: string, s: Shape, count: number, tinted = true) => {
      const g = s.done();
      this.trash.push(g);
      this.pools[n] = new Pool(g, this.paint, count, this.scene, false, tinted);
    };
    mk("bit", new Shape().ball(0.036, 0, 0, 0, 0xffffff, { seg: 6, glow: 1.8 }), 260);
    mk("ring", new Shape().ring(1, 0.014, 0, 0, 0, 0xffffff, { glow: 2.4, seg: 56 }), 14);
    mk("halo", new Shape().ring(0.5, 0.03, 0, 0.03, 0, 0xffffff, { rx: PI / 2, glow: 2.4, seg: 28 }), 6);
    const s = new THREE.Shape();
    for (let i = 0; i <= 10; i += 1) { const r = i % 2 ? 0.45 : 1; const a = (i / 10) * PI * 2 + PI / 2; if (i) s.lineTo(Math.cos(a) * r, sin(a) * r); else s.moveTo(Math.cos(a) * r, sin(a) * r); }
    mk("star", new Shape().add(new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false }), 0, 0, 0, 0xffffff, { glow: 1.5 }), 150);

    const drop = (k: DropId, q: Shape) => { const g = q.done(); this.trash.push(g); this.drops[k] = new Pool(g, this.paint, 2, this.scene, true); };
    // Plate of rice with saffron, chilli and a lemon; a tulip glass; one red pepper; the blue eye.
    const b = new Shape().lathe([[0.02, 0], [0.24, 0.01], [0.34, 0.07], [0.32, 0.075], [0.02, 0.03]], 0, -0.12, 0, 0xf6f0e2).ball(0.25, 0, -0.06, 0, 0xffb52e, { sy: 0.62, glow: 0.35 });
    for (let i = 0; i < 26; i += 1) { const a = i * 2.4, r = 0.21 * Math.sqrt(i / 26); b.cap(0.012, 0.05, Math.cos(a) * r, -0.06 + 0.155 * Math.sqrt(max(0, 1 - (r / 0.25) ** 2)), sin(a) * r, i % 3 ? 0xfff6dc : 0xff7a1a, { rx: a, rz: a * 2, seg: 5, glow: 0.3 }); }
    drop("biryani", b.ball(0.06, 0.08, 0.1, 0.06, 0x9c4a22).ball(0.055, -0.09, 0.1, -0.02, 0x8a3c1a).cap(0.018, 0.12, 0, 0.13, 0.08, 0x3fae3a, { rz: 1.2, glow: 0.4 }));
    drop("chai", new Shape().lathe([[0.001, -0.2], [0.1, -0.2], [0.13, -0.12], [0.085, 0.0], [0.13, 0.16], [0.12, 0.16]], 0, 0, 0, 0xc23a10, { glow: 0.7 }).cyl(0.135, 0.128, 0.02, 0, 0.165, 0, 0xfff3dd, { glow: 0.3 }).lathe([[0.02, 0], [0.2, 0.01], [0.24, 0.045], [0.22, 0.045]], 0, -0.24, 0, 0xffffff));
    drop("mirchi", new Shape().lock([[0, 0.2, 0], [0.03, 0.08, 0], [0.02, -0.08, 0], [-0.08, -0.26, 0]], 0.09, 0xff1f1f, { glow: 0.5 }).lock([[0, 0.17, 0], [0.01, 0.25, 0], [0.06, 0.32, 0]], 0.03, 0x3fae3a, { glow: 0.3 }));
    drop("nazar", new Shape().ball(0.26, 0, 0, 0, 0x1433c8, { sz: 0.36, glow: 0.5, seg: 24 }).ball(0.175, 0, 0, 0.045, 0xffffff, { sz: 0.36, glow: 0.3, seg: 20 }).ball(0.125, 0, 0, 0.075, 0x4ab8ff, { sz: 0.36, glow: 0.7, seg: 18 }).ball(0.065, 0, 0, 0.105, 0x05060c, { sz: 0.36, seg: 14 }));

    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, "rgba(255,255,255,.7)"); gr.addColorStop(0.5, "rgba(255,255,255,.3)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
    const soft = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, opacity: 0.5 });
    const quad = new THREE.PlaneGeometry(1, 1);
    this.trash.push(soft, mat, quad);
    this.pools.puff = new Pool(quad, mat, 220, this.scene, false, true);
    this.pools.puff.mesh.renderOrder = 5;
  }

  /* --- sparks and dust ------------------------------------------------------------------------- */

  private burst(n: number, x: number, y: number, z: number, colors: number[], power: number, size = 1) {
    for (let i = 0; i < n && this.bits.length < 255; i += 1) {
      const a = Math.random() * PI * 2, u = 0.3 + Math.random() * 0.7;
      this.bits.push({ x, y, z, vx: Math.cos(a) * power * u, vy: sin(a) * power * u * 0.8 + power * 0.25, vz: (Math.random() - 0.3) * power * 0.5, s: size * (0.5 + Math.random()), life: 0.35 + Math.random() * 0.4, age: 0, c: new THREE.Color(colors[i % colors.length]), grow: 0, spin: Math.random() * 14, fall: 14 });
    }
  }
  private puff(x: number, y: number, z: number, c: number, s: number, life: number, v: [number, number, number], grow = 1.4) {
    if (this.puffs.length < 215) this.puffs.push({ x, y, z, vx: v[0], vy: v[1], vz: v[2], s, life, age: 0, c: new THREE.Color(c), grow, spin: Math.random() - 0.5, fall: 0 });
  }
  private ring(x: number, y: number, z: number, c: number, size: number) {
    if (this.rings.length < 14) this.rings.push({ x, y, z, size, age: 0, c: new THREE.Color(c), flat: y < 0.4 });
  }

  /** What a blow does: to the air, and to the body it lands on. */
  private struck(v: Fighter, by: Fighter, a: AttackId, blocked: boolean, saved: boolean) {
    const at = ATTACKS[a];
    const tall = castOf(v.look).tall * SCALE;
    // Where it was aimed, going the way it was going.
    const aim = aimOf(by);
    const mark = this.marks[by.seat];
    const true_ = aim && Math.abs(mark.x - v.x) < 0.9;
    const y = true_ ? mark.y : v.y + tall * (at.low ? 0.15 : kicks(a) || a === "sig" ? 0.62 : v.crouch ? 0.6 : 0.86);
    const x = true_ ? mark.x + by.face * 0.08 : v.x - by.face * 0.25;
    const dir = this.limbV[by.seat].clone().multiply(new THREE.Vector3(by.face, 1, 1));
    dir.x = max(dir.x, 2, Math.abs(dir.z) * 1.2);
    dir.normalize().multiply(new THREE.Vector3(by.face, 0.5, 1));
    if (a === "upper") dir.y = 0.7;
    // A right hand turns a face to its own right, a left hand to its left.
    v.side = Math.abs(dir.z) > 0.25 ? -Math.sign(dir.z) * by.face : aim?.limbs[0]?.endsWith("L") ? 1 : -1;
    if (saved) { this.burst(26, x, y, 0.2, [0x2a7bff, 0xffffff], 8); this.ring(x, y, 0.2, 0x4ab8ff, 2.4); return; }
    this.burst(blocked ? 8 : at.heavy ? 26 : 13, x, y, 0.25, blocked ? [0x9ad8ff, 0xffffff] : by.hot > 0 ? [0xff5a1f, 0xffd23f] : [0xffd23f, 0xffffff, 0xff8a3d], at.heavy ? 9 : 6);
    if (at.heavy && !blocked) this.ring(x, y, 0.2, 0xffe3a0, 2.2);
    this.shake = max(this.shake, blocked ? 0.12 : at.heavy ? 0.5 : 0.2);
    const up = (y - v.y) / tall;
    const part = at.low ? "legL" : up < 0.72 && !v.crouch ? "chest" : "head";
    bodyOf(this.rigOf(v)).hit(part, dir, (blocked ? 2.5 : at.fells ? 12 : part === "chest" && !at.fells ? 6.5 : at.heavy ? 9 : 5.5) / v.kit.weight);
  }

  private react(e: FightEvent) {
    switch (e.e) {
      case "hit": this.struck(e.who, e.by, e.a, e.blocked, Boolean(e.saved)); if (e.dmg > 6) this.cheer = max(this.cheer, 0.8); break;
      case "knock": {
        const b = this.rigOf(e.who).bones;
        const at = b ? b[e.spot].getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(e.who.x, 1.5, 0);
        bodyOf(this.rigOf(e.who)).hit(e.spot === "head" ? "head" : "chest", new THREE.Vector3(e.by.face, 0.15, 0), e.last ? 9 : 4);
        this.burst(e.last ? 30 : 10, at.x, at.y, at.z + 0.2, [0xffffff, 0xffd23f], e.last ? 8 : 4);
        if (e.last) this.ring(at.x, at.y, at.z + 0.2, 0xffffff, 3.4);
        this.shake = max(this.shake, e.last ? 0.7 : 0.3);
        this.cheer = max(this.cheer, 1.2);
        break;
      }
      case "smoke": for (let i = 0; i < 34; i += 1) this.puff(e.who.x + (Math.random() - 0.5) * 1.1, 0.2 + Math.random() * 2, 0.3, [0x4a4f45, 0x5d6356, 0x3a3f36][i % 3], 0.9, 0.7, [(Math.random() - 0.5) * 1.4, 0.5, 0]); break;
      case "beat": {
        // Words do not knock anybody about.
        if (e.soft) break;
        bodyOf(this.rigOf(e.who)).hit(e.last ? "chest" : e.i % 2 ? "head" : "chest", new THREE.Vector3(-e.who.face, e.last ? 0.6 : 0.1, 0), e.last ? 13 : 6);
        this.cheer = 1.4;
        break;
      }
      case "foil": {
        const x = e.who.x + e.who.face * 0.45;
        this.burst(46, x, 1.35, 0.25, [0x7fe8ff, 0xffffff, 0x4ab8ff], 9);
        this.ring(x, 1.3, 0.2, 0x7fe8ff, 3.6);
        this.shake = max(this.shake, 0.5);
        break;
      }
      case "land": case "dash": for (let i = 0; i < 5; i += 1) this.puff(e.who.x + (Math.random() - 0.5) * 0.8, 0.1, 0.3, 0xd9b9a8, 0.4, 0.5, [(Math.random() - 0.5) * 3, 0.5, 0]); break;
      case "thud": this.shake = 1; this.ring(e.who.x, 0.1, 0, 0xffe3a0, 6); this.cheer = 2; bodyOf(this.rigOf(e.who)).hit("chest", new THREE.Vector3(0, 0.6, 0.2), 9); break;
      case "swing": if (e.a === "sig" && e.who.look === "mujahid") for (let i = 0; i < 22; i += 1) this.puff(e.who.x + (Math.random() - 0.5), 0.3 + Math.random() * 1.8, 0.3, [0x4a4f45, 0x5d6356, 0x3a3f36][i % 3], 0.8, 0.8, [(Math.random() - 0.5) * 3, 0.6, 0], 1.4); break;
      case "down": this.shake = max(this.shake, 0.35); for (let i = 0; i < 8; i += 1) this.puff(e.who.x + (Math.random() - 0.5) * 1.6, 0.1, 0.4, 0xd9b9a8, 0.5, 0.7, [(Math.random() - 0.5) * 4, 0.7, 0]); break;
      case "jump": for (let i = 0; i < 3; i += 1) this.puff(e.who.x, 0.08, 0.2, 0xd9b9a8, 0.35, 0.4, [(Math.random() - 0.5) * 3, 0.3, 0]); break;
      case "pick": this.burst(34, e.who.x, 1.4, 0.3, { biryani: [0xffb52e, 0xfff3c0], chai: [0xff5a2a, 0xffffff], mirchi: [0xff1f1f, 0xffd23f], nazar: [0x2a7bff, 0xffffff] }[e.kind], 6); this.ring(e.who.x, 0.1, 0, 0xffd23f, 2.6); break;
      case "full": this.ring(e.who.x, 0.1, 0, 0xffd23f, 4); this.burst(40, e.who.x, 1, 0.2, [0xffd23f, 0xff3d9a], 7); break;
      case "super": this.flash = 1; this.shake = 0.4; this.cheer = 2; break;
      case "tag": {
        this.cheer = max(this.cheer, 1.6);
        this.ring(e.who.x, 0.1, 0, 0x7fe8ff, 3.6);
        this.burst(18, e.who.x, 1.8, 0.2, [0x7fe8ff, 0xffffff], 5);
        // Gone in a cloud, for whoever could not walk back.
        if (e.from.beaten) for (let i = 0; i < 12; i += 1) this.puff(e.from.x + (Math.random() - 0.5), 0.2 + Math.random(), -BACK, 0xe8d8ff, 0.7, 0.8, [(Math.random() - 0.5) * 2, 0.8, 0]);
        break;
      }
      case "ko": this.shake = 1; this.flash = 0.6; this.cheer = 5; break;
      case "win": this.cheer = 5; for (let i = 0; i < 40; i += 1) this.stars.push({ x: e.who.x + (Math.random() - 0.5) * 5, y: 5 + Math.random() * 2, z: (Math.random() - 0.5) * 2, vx: 0, vy: 0, vz: 0, s: 0.08 + Math.random() * 0.07, life: 3, age: 0, c: new THREE.Color([0xffd23f, 0xff3d9a, 0x2de2e6, 0xa6ff4d][i % 4]), grow: 0, spin: 3 + Math.random() * 4, fall: 1.6 }); break;
      case "enter": this.cheer = 2; break;
    }
  }
  /** Up until it is taken down again. */
  say(who: Fighter, text: string, double = false) {
    const w = this.words.find((q) => q.who === who && Boolean(q.double) === double && q.until > this.time) ?? this.words.find((q) => q.until <= this.time) ?? this.words[0];
    w.who = who;
    w.double = double;
    w.el.dir = "auto";
    w.until = Infinity;
    w.el.textContent = text;
    w.el.classList.remove("fight-say--fan");
    // The lecture does not fit on one line.
    w.el.classList.toggle("fight-say--long", text.length > 34);
  }

  hush(who: Fighter) {
    for (const w of this.words) if (w.who === who) w.until = this.time + (this.g.aside?.by === who ? Math.max(0.2, WALL.back - this.g.aside.t) : 0.2);
  }

  /* --- every frame -------------------------------------------------------------------------------- */

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.size = { w, h };
    const ratio = this.power.ratio(w, h);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.post.size(w, h, ratio, this.quality);
    this.mirror.size(w, h, ratio, this.quality);
    this.camera.aspect = w / h;
  }
  /** Drops detail when a device cannot keep up, and brings it back when it can. */
  private pace(dt: number) {
    if (!this.drawn || !this.power.tick(dt)) return;
    // Turning the light's shadow off outright would rebuild every material on the spot.
    this.renderer.shadowMap.autoUpdate = this.quality > 0;
    this.sun.shadow.intensity = this.quality > 0 ? 1 : 0;
    this.resize();
  }
  /** Nothing is shown until everything has been built once, or it has taken too long. */
  private drawn = false;
  private async prepare(dressed: Promise<unknown>) {
    const late = new Promise((ok) => setTimeout(ok, 3500));
    await Promise.race([dressed.then(() => (this.gone ? undefined : warm(this.renderer, this.scene, this.camera)), () => undefined), late]);
    this.drawn = true;
  }

  frame(real: number) {
    const g = this.g;
    this.pace(real);
    this.time += real;
    // Bodies freeze with the blow and crawl through the knockout like everything else.
    const dt = g.hold > 0 ? real * 0.06 : real * g.slow;
    this.placeFighters(dt);
    if (!g.aside) { this.placeBench(dt); this.placeCrowd(real); }
    this.placeDrops();
    this.placeBits(g.aside ? 0 : dt);
    this.moveCamera(real);
    this.placeWords();

    const u = this.post.grade.uniforms;
    const near = (a: number, b: number, k: number) => a + (b - a) * min(1, real * k);
    this.flash = max(0, this.flash - real * 1.8);
    u.time.value = this.time;
    u.rush.value = near(u.rush.value, this.flash * 0.8, 14);
    const low = g.me && g.stage === "fight" && g.me.hp < 22 ? 0.55 : 0;
    u.danger.value = near(u.danger.value, low, 4);
    (this.sky.material as THREE.ShaderMaterial).uniforms.time.value = this.time;
    this.mirror.uniforms.uTime.value = this.time;
    if (this.ferry) this.ferry.position.x = -70 + ((this.time * 1.6) % 160);
    this.tent?.frame(this.time, min(1, this.cheer / 1.2), this.quality);
    if (!this.drawn) return;
    if (this.floor && this.water) this.mirror.draw(this.renderer, this.scene, this.camera, this.sun, [this.floor, this.water, this.pools.puff.mesh, ...this.rigs.flatMap((q) => (q.vibe ? [q.vibe.group] : []))]);
    this.post.render(real, this.time);
  }

  private to = new THREE.Vector3();
  /** Where a hand or a foot ought to end up, and how far to slide in so that it can. */
  private warp(f: Fighter, dt: number): { shift: number; reach?: Drive["reach"] } {
    const i = f.seat, v = this.g.other(f), mark = this.marks[i], face = f.face;
    const rig = this.rigOf(f), body = this.rigOf(v).bones, own = rig.bones;
    const aim = this.g.special || f.grab ? null : aimOf(f);
    const gap = (v.x - f.x) * face;
    let want = 0, reach: Drive["reach"];
    if (f.grab?.k === "fin" && own && body) {
      const fin = finOf(f.grab.look), t = f.grab.t;
      reach = [];
      // Both hands on them for as long as they have hold.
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
        const w = limb ? smooth(1 - Math.abs(t - at) / 0.1) : 0;
        if (!limb || w <= 0) continue;
        const to = body[spot].getWorldPosition(new THREE.Vector3());
        to.x -= Math.sign(to.x - f.x || 1) * (limb === "shinR" ? 0.3 : 0.2);
        reach = [...reach.filter((r) => r.part !== limb), { part: limb, to, w }];
      }
    }
    if (aim && aim.limbs.length && own && body && (f.landed || (gap > 0.1 && gap < 2.7 && v.down <= 0))) {
      // There a moment before it counts, and gone again once it has.
      const w = aim.t < aim.from ? smooth(aim.t / (aim.from * 0.92)) : 1 - smooth((aim.t - aim.to) / ((aim.dur - aim.to) * 0.6));
      if (w > 0 || aim.more) {
        const limb = aim.limbs[0];
        // Follows them until it lands. After that they fly and the fist does not.
        if (!f.landed) {
          const y = this.at2;
          if (aim.low) {
            // The nearer leg: just above the ankle, or the thigh for a leg kick.
            body.footL.getWorldPosition(mark); body.footR.getWorldPosition(y);
            const near = (y.x - mark.x) * face < 0 ? "R" : "L";
            body[`shin${near}`].getWorldPosition(mark);
            if (f.act === "low") mark.lerp(body[`foot${near}`].getWorldPosition(y), 0.72);
            mark.x -= face * 0.13;
          } else if (kicks(f.act) || limb.startsWith("shin") || (f.act === "sig" && limb.startsWith("fore"))) {
            body.hips.getWorldPosition(mark); body.chest.getWorldPosition(y);
            mark.lerp(y, 0.6); mark.x -= face * 0.25;
          } else {
            body.head.getWorldPosition(mark);
            mark.y += f.act === "upper" ? 0 : 0.08; mark.x -= face * 0.2;
          }
          // A knee has only the thigh behind it: aimed at the front of them, or the rest arrives as well.
          if (limb.startsWith("shin")) mark.x -= face * 0.1;
          if (limb.startsWith("fore")) mark.x += face * 0.12;
        }
        const foot = limb.startsWith("foot") || limb.startsWith("shin"), side = limb.slice(-1) as "L" | "R";
        const root = own[`${foot ? "leg" : "arm"}${side}`].getWorldPosition(this.at2);
        const mid = own[`${foot ? "shin" : "fore"}${side}`], end = own[`${foot ? "foot" : "hand"}${side}`];
        const long = (mid.position.length() + (limb.startsWith("shin") || limb.startsWith("fore") ? 0 : end.position.length())) * SCALE * 0.96;
        // As high as they can get it, which is not everybody's chin.
        const high = clamp(mark.y - root.y, -long, long * (foot ? 0.72 : 0.8));
        const z = mark.z - root.z;
        const span = Math.sqrt(max(0.02, long * long - high * high - z * z));
        // Between the blows of one string they stay in close.
        want = clamp((mark.x - root.x) * face + this.shift[i] - span, -0.35, 1.25) * (aim.more ? smooth(f.actT / (ATTACKS[f.act!].from * 0.92)) : w);
        const to = this.to.set(mark.x, root.y + high, mark.z);
        reach = aim.limbs.map((part, k) => ({ part, to: aim.limbs.length > 1 ? to.clone().add(new THREE.Vector3(0, k ? 0 : -0.06, k ? 0.1 : -0.1)) : to, w }));
      }
    }
    this.shift[i] += (want - this.shift[i]) * (1 - Math.exp(-dt * (want ? 45 : 16)));
    return { shift: this.shift[i] * face, reach };
  }
  private at2 = new THREE.Vector3();
  /** Where each of them is aiming, and how fast what they hit with is going. */
  private marks = [new THREE.Vector3(), new THREE.Vector3()];
  private limbAt = [new THREE.Vector3(), new THREE.Vector3()];
  private limbV = [new THREE.Vector3(), new THREE.Vector3()];
  private limbOn = ["", ""];
  private follow(f: Fighter, dt: number) {
    const i = f.seat, limb = aimOf(f)?.limbs[0], b = this.rigOf(f).bones;
    if (!limb || !b) { this.limbOn[i] = ""; return; }
    if (dt <= 0) return;
    const key = `${f.acts}${limb}`;
    const p = b[limb].getWorldPosition(this.at2);
    if (this.limbOn[i] === key) this.limbV[i].lerp(p.clone().sub(this.limbAt[i]).multiplyScalar(1 / dt), 0.5);
    else this.limbV[i].set(f.face * 3, 0, 0);
    this.limbOn[i] = key;
    this.limbAt[i].copy(p);
  }

  private rigOf(f: Fighter | Seat) {
    if ("rig" in f) return f.rig;
    return this.rigs[(f.slot ?? 0) * 2 + f.seat];
  }

  /** Two against two: whoever is resting stands behind the ring, and whoever is finished lies there. */
  private placeBench(dt: number) {
    const g = this.g;
    if (g.tag) for (const at of g.f) {
      const f = g.partner(at)!, rig = this.rigOf(f);
      rig.root.visible = !g.special && !(g.stage === "enter" && g.t < f.seat * ENTRANCE - 0.05);
      if (!rig.root.visible) continue;
      const show = poseOf(f, g.stage === "enter" ? { ...REST, t: g.t } : g, this.time);
      const talk = this.words.some((w) => w.who === f && w.until > this.time);
      applyPose(rig, show.pose, show.snap, dt, { mood: g.mood(f), time: this.time, talk, face: f.face, x: f.x, y: f.y, show, z: -BACK * smooth(f.back ?? 1), feel: 0.8 });
      if (rig.vibe) { rig.vibe.group.visible = false; for (const q of rig.glow) q.visible = false; }
    }
  }

  private placeFighters(dt: number) {
    const g = this.g;
    const s = g.special;
    let acts: { by: Act; to: Act } | null = null;
    if (s) acts = this.supers.play(s, this.rigOf(s.by), this.rigOf(s.to), this.time, dt);
    else this.supers.hide();
    // Hers takes the colour out of everything.
    this.grey += ((s?.id === "dread" && s.t > 0.2 && s.t < 11.6 ? 1 : 0) - this.grey) * (1 - Math.exp(-dt * 6));
    const wash = this.grey > 0.01 ? `saturate(${(1 - this.grey * 0.72).toFixed(2)}) brightness(${(1 - this.grey * 0.14).toFixed(2)})` : "";
    if (wash !== this.washed) { this.washed = wash; this.renderer.domElement.style.filter = wash; }
    for (const f of g.f) {
      const rig = this.rigOf(f);
      const talk = this.words.some((w) => w.who === f && !w.double && w.until > this.time);
      if (g.aside) {
        // Everybody else stays exactly as they were.
        if (g.aside.by !== f) continue;
        const { show, z, turn } = wallShow(f, g.aside.t, GLASS - 1);
        applyPose(rig, show.pose, show.snap, dt, { mood: g.aside.t < WALL.there ? "smug" : g.aside.t < WALL.back ? "proud" : "smug", time: this.time, talk, face: f.face, x: f.x, y: 0, show, z, turn, feel: 0.25 });
        continue;
      }
      const act = s && acts ? (s.by === f ? acts.by : acts.to) : null;
      // Nearer the front row for a moment, and back again.
      this.deep[f.seat] = act ? (act.z ?? 0) : this.deep[f.seat] * Math.exp(-dt * 5);
      if (act) {
        const lying = act.pose === LYING;
        const mood = act.mood ?? g.mood(f);
        applyPose(rig, poseFrom(act.pose), act.snap ?? 16, dt, { mood, time: this.time, talk: talk && mood !== "asleep", face: f.face, x: f.x + (act.x ?? 0), y: act.y ?? 0, feel: 0.5, real: act.real, reach: act.reach, z: this.deep[f.seat], limp: lying ? 0.95 : (act.y ?? 0) > 0.3 && s!.to === f && s!.id !== "jakho" ? 0.75 : 0 });
      } else {
        const show = poseOf(f, g, this.time);
        const { shift, reach } = this.warp(f, dt);
        applyPose(rig, show.pose, show.snap, dt, { mood: g.mood(f), time: this.time, talk, face: f.face, x: f.x + (show.x ?? 0) + shift, y: f.down > 0 || f.grab ? f.y : hang(f.y, f.vy, GRAVITY), show, reach, z: this.deep[f.seat] + (show.z ?? 0), feel: f.act ? 0.3 : 0.8 });
        this.follow(f, dt);
        // A glance at the front row, so a face is a face and not a profile.
        if (rig.bones && f.down <= 0 && !f.grab) rig.bones.head.rotateY(-0.42 * f.face);
      }
      // The second to arrive is not on the stage until their name is called.
      rig.root.visible = !(g.stage === "enter" && g.t < f.seat * ENTRANCE - 0.05);
      if (rig.vibe) {
        // The aura is earned: it only burns once the bar is full. The gas keeps for the special.
        const lit = rig.look.aura ? f.xp >= 100 || s?.by === f : rig.look.gas ? false : true;
        rig.vibe.group.visible = lit && !(f.down > 0 && rig.look.aura);
        for (const q of rig.glow) q.visible = lit;
        rig.vibe.tick(this.time, 0, rig.look.tall * SCALE);
      }
      if (f.hot > 0 && Math.random() < dt * 30) this.puff(f.x + (Math.random() - 0.5) * 0.7, f.y + 0.4 + Math.random() * 1.6, 0.2, [0xff5a1f, 0xffc12e][Math.floor(Math.random() * 2)], 0.4, 0.5, [0, 1.8, 0], -0.4);
      if (f.xp >= 100 && !s && g.stage === "fight" && Math.random() < dt * 22) this.burst(1, f.x + (Math.random() - 0.5) * 0.9, f.y + 0.2, 0.2, [0xffd23f, 0xff8ae0], 2.2, 0.8);
    }
    // Whatever is in a hand is put there once the hand is where it is going to be.
    if (s) this.supers.hold();
  }

  private deep = [0, 0];
  private grey = 0;
  private washed = "";

  private placeCrowd(dt: number) {
    this.cheer = max(0, this.cheer - dt);
    const g = this.g;
    const mid = (g.f[0].x + g.f[1].x) / 2;
    this.crowd.forEach((c, i) => {
      // A slow phone draws fewer of them, but never leaves out its own.
      c.rig.root.visible = this.quality > 1 || c.me || i < (this.quality ? 4 : 2);
      if (!c.rig.root.visible) return;
      const says = c.loud > this.time;
      const loud = this.cheer > 0.1 || says;
      const t = this.time + i * 0.7;
      const s = g.special;
      const mood: Mood = s ? ({ mujahid: "disgusted", saddy: "sleepy", nada: "happy", lilichka: "happy", lulu: "happy", dread: "crying", gift: "happy", cook: "disgusted", crack: "disgusted", basim: "disgusted" } as Record<string, Mood>)[s.id] ?? "shocked" : g.stage === "over" ? "happy" : loud ? "shocked" : g.f.some((f) => f.hp < 25) ? "scared" : castOf(c.look).rests;
      setPose(c.rig, { mode: loud && !s && (g.stage !== "fight" || says || i % 2 === 0) ? "win" : "idle", stride: 0, air: 0, spin: 0, stumble: 0, lean: 0, smoking: false, time: t, mood, talk: loud && (says || !this.crowd.some((q) => q.loud > this.time)) }, dt);
      const root = c.rig.root;
      root.position.set(c.x, (root.userData.y ?? 0) + (g.tag ? BOX.y : 0), c.z);
      // Facing the front row, eyes on the fight.
      root.rotation.y = PI + clamp((mid - c.x) * 0.11, -0.7, 0.7);
      moveBody(c.rig);
      if (c.rig.vibe) c.rig.vibe.group.visible = !(c.rig.look.aura || c.rig.look.gas);
      for (const q of c.rig.glow) q.visible = false;
      c.rig.vibe?.tick(this.time, 0, c.rig.look.tall * SCALE);
    });
  }

  private placeDrops() {
    const g = this.g;
    const live = g.stage === "fight" ? g.live() : [];
    this.pools.halo.begin();
    for (const k of Object.keys(this.drops) as DropId[]) this.drops[k].begin();
    for (const d of live) {
      const t = g.length - g.clock - d.at;
      const fall = clamp(t / 0.7, 0, 1);
      const y = 1 + (1 - fall * fall) * 6 + sin(this.time * 3) * 0.1;
      // Blinks before it goes.
      if (t > DROP_STAYS - 2 && sin(this.time * 18) > 0.4) continue;
      this.drops[d.kind].put(d.x, y, 0.1, 1.25, 0.25, sin(this.time * 2) * 0.6, 0);
      this.pools.halo.put(d.x, 0.02, 0.1, 1 + sin(this.time * 6) * 0.08, 0, 0, 0, HALO[d.kind]);
    }
    this.pools.halo.end();
    for (const k of Object.keys(this.drops) as DropId[]) this.drops[k].end();
  }

  private placeBits(dt: number) {
    const fly = (list: Bit[], pool: Pool, show: (b: Bit, p: number) => void) => {
      pool.begin();
      for (let i = list.length - 1; i >= 0; i -= 1) if ((list[i].age += dt) >= list[i].life) list.splice(i, 1);
      for (const b of list) {
        b.vy -= b.fall * dt;
        b.x += b.vx * dt; b.y = max(0.05, b.y + b.vy * dt); b.z += b.vz * dt;
        show(b, b.age / b.life);
      }
      pool.end();
    };
    fly(this.bits, this.pools.bit, (b, p) => this.pools.bit.put(b.x, b.y, b.z, b.s * (1 - p * p), b.age * b.spin, b.age * b.spin * 0.7, 0, b.c));
    fly(this.stars, this.pools.star, (b, p) => this.pools.star.put(b.x, b.y, b.z, b.s * (1 - p ** 3), sin(b.age * b.spin) * 0.6, b.age * b.spin, b.age * b.spin * 0.5, b.c));
    fly(this.puffs, this.pools.puff, (b, p) => this.pools.puff.put(b.x, b.y, b.z, max(0.01, (b.s + b.grow * b.age) * min(1, p * 6) * (1 - p * p)), 0, 0, b.age * b.spin, b.c));
    const r = this.pools.ring;
    r.begin();
    this.rings = this.rings.filter((q) => (q.age += dt) < 0.45);
    for (const q of this.rings) { const p = q.age / 0.45; const s = q.size * (0.12 + 0.55 * (1 - (1 - p) ** 3)); r.put(q.x, q.y, q.z, s, q.flat ? PI / 2 : 0, 0, 0, this.tint.copy(q.c).multiplyScalar(1 - p)); }
    r.end();
  }
  private tint = new THREE.Color();

  private moveCamera(dt: number) {
    const g = this.g;
    const [a, b] = g.f;
    const c = this.cam;
    const wide = this.size.w / this.size.h;
    const apart = abs(a.x - b.x);
    const high = max(hang(a.y, a.vy, GRAVITY), hang(b.y, b.vy, GRAVITY));
    // Far enough for both, whatever the shape of the screen.
    let d = max(4.35, (apart + 1.9) / (0.65 * wide)) + high * 0.35;
    let x = clamp((a.x + b.x) / 2, -3.6, 3.6);
    let y = 1.45 + high * 0.3;
    let ly = 1.22 + high * 0.38;
    let side = 0;
    let k = 7;
    const s = g.special;
    const tallOf = (f: Fighter) => castOf(f.look).tall * SCALE;
    if (g.stage === "enter") {
      const f = g.f[g.t < ENTRANCE ? 0 : 1];
      const t = max(0, g.t - f.seat * ENTRANCE);
      const near = smooth((t - 1.5) / 1);
      const show = poseOf(f, g, this.time);
      x = f.x + (show.x ?? 0) * 0.75 - f.face * 0.5;
      d = 6.2 - near * 2.7;
      ly = 1.25 + near * (tallOf(f) * 0.8 - 1.25);
      y = ly + 0.1; side = f.face * (0.7 - near * 0.3); k = 11;
    } else if (g.aside && g.aside.t < WALL.end - 0.7) {
      // Eye to eye with whoever is holding the phone.
      x = g.aside.by.x; ly = tallOf(g.aside.by) * 0.9; y = ly; d = GLASS; k = 3.5;
    } else if (s && s.t < FLASH) {
      x = s.by.x; ly = tallOf(s.by) * 0.86; y = ly - 0.12; d = 2.7 - s.t * 0.5; side = s.by.face * 0.7; k = 16;
    } else if (s) {
      d = s.id === "moses" ? 8 : s.id === "bus" ? 7.6 : s.id === "rewind" || s.id === "gift" || s.id === "crack" || s.id === "beau" ? 6.6 : s.id === "assel" ? 8.4 : s.id === "jakho" || s.id === "saddy" || s.id === "lulu" ? 6 : 5.4;
      x = s.at - (s.id === "moses" ? s.by.face * 0.9 : 0);
      ly = s.id === "assel" ? 1.95 : s.id === "time" || s.id === "rewind" || s.id === "bus" ? 1.75 : 1.5; y = 1.7 + (s.id === "jakho" ? 0.2 : 0);
      side = sin(s.t * 0.5) * 0.8;
      const { hits } = superOf(s.id);
      // A look at whoever has the best or the worst of it, while they still have something to say.
      const shot = (CLOSE[s.id] ?? []).find(([from, to]) => s.t > from && s.t < to);
      if (shot) { const who = s[shot[2]]; x = who.x; ly = tallOf(who) * shot[3]; y = ly + (s.id === "biryani" ? 0.35 : 0.05); d = shot[4] ?? 3.3; side = who.face * 0.5; k = 6; }
      else if (s.t > hits[hits.length - 1][0]) { x = s.at + s.by.face * 0.9; ly = 1.3; y = 1.5; k = 5; }
    } else if (g.stage === "over" && g.st < 1.5) {
      const loser = g.f.find((f) => f !== g.roundWinner)!;
      d = 5.2; x = clamp(loser.x, -4.5, 4.5); y = 1.1; ly = 1; k = 5;
    } else if (g.stage === "over" || g.stage === "done") {
      const w = g.stage === "done" ? g.winner : g.roundWinner;
      if (w) { d = 4.5; x = w.x + (g.stage === "done" ? 0.9 : 0); ly = tallOf(w) * 0.66; y = ly + 0.05; side = -w.face * 0.6; k = 3.2; }
    }
    if (!c.ready) { k = 1000; c.ready = true; }
    const e = 1 - Math.exp(-dt * k);
    c.x += (x + side - c.x) * e; c.y += (y - c.y) * e; c.z += (d - c.z) * e;
    c.lx += (x - c.lx) * e; c.ly += (ly - c.ly) * e;
    this.shake = max(0, this.shake - dt * 2.6);
    const q = this.shake * this.shake * 0.14;
    const cam = this.camera;
    cam.fov = 36;
    cam.position.set(c.x + sin(this.time * 61) * q, max(0.35, c.y + sin(this.time * 73) * q), c.z);
    cam.lookAt(c.lx + sin(this.time * 47) * q * 0.6, c.ly + sin(this.time * 53) * q * 0.6, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.sky.position.copy(cam.position);
  }

  private v = new THREE.Vector3();
  private tags: { el: HTMLElement; f: Fighter }[] = [];
  private placeWords() {
    const { w, h } = this.size;
    this.tags.forEach(({ el, f }) => {
      const rig = this.rigOf(f), talks = Boolean(this.g.aside) || this.words.some((q) => q.who === f && q.until > this.time);
      const on = rig.root.visible && !talks;
      el.style.display = on ? "" : "none";
      if (!on) return;
      const p = headOf(rig, this.v);
      p.y += 0.42;
      p.project(this.camera);
      const half = el.offsetWidth / 2 + 6;
      el.style.transform = `translate(${clamp((p.x * 0.5 + 0.5) * w, half, w - half).toFixed(0)}px,${clamp((-p.y * 0.5 + 0.5) * h, 110, h - 40).toFixed(0)}px) translate(-50%,-100%)`;
    });
    for (const c of this.crowd) {
      const on = c.rig.root.visible && !this.g.special && c.loud <= this.time && this.g.stage !== "enter";
      c.tag.style.display = on ? "" : "none";
      if (!on) continue;
      // On the railing in front of them, out of the way of the faces.
      const p = this.v.set(c.x, this.g.tag ? BOX.y + 0.72 : 0.5, this.g.tag ? BOX.z + 0.9 : c.z + 0.3).project(this.camera);
      c.tag.style.transform = `translate(${((p.x * 0.5 + 0.5) * w).toFixed(0)}px,${((-p.y * 0.5 + 0.5) * h).toFixed(0)}px) translate(-50%,-50%)`;
    }
    for (const q of this.words) {
      const on = q.who && q.until > this.time;
      q.el.style.display = on ? "" : "none";
      if (!on) continue;
      const rig = this.rigOf(q.who!);
      const p = (this.g.special?.by === q.who && this.supers.head(Boolean(q.double), this.v)) || headOf(rig, this.v);
      p.y += 0.5;
      p.project(this.camera);
      const half = min(q.el.offsetWidth / 2 + 8, w / 2);
      const x = clamp((p.x * 0.5 + 0.5) * w, half, w - half);
      const y = clamp((-p.y * 0.5 + 0.5) * h, 96 + q.el.offsetHeight * 0.4, h - 90);
      q.el.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px) translate(-50%,-100%)`;
    }
  }

  private gone = false;
  dispose() {
    this.gone = true;
    this.off();
    this.words.forEach((w) => w.el.remove());
    this.tags.forEach(({ el }) => el.remove());
    this.audience([]);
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
/** How far from the stage the glass is when somebody comes up to it. */
const GLASS = 4.8;
const HALO: Record<DropId, THREE.Color> = { biryani: new THREE.Color(0xffb52e), chai: new THREE.Color(0xff6a3a), mirchi: new THREE.Color(0xff2a2a), nazar: new THREE.Color(0x3a8aff) };
