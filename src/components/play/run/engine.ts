import * as THREE from "three";
import {
  ITEMS, ITEM_KINDS, LANES, OBSTACLES, TRACK_W, buildLane, isThrowable, laneX, obstacleZ, paceAt, potAt, trackX,
  type ItemKind, type LaneMap, type Obstacle, type ObstacleKind,
} from "@/lib/play/run";
import type { RunLines } from "@/lib/play/types";
import { GROUP_COLOR, iconUrl } from "./icons";
import { U, bend, canvasTexture, disposeTree, softDot, worldMaterial } from "./gfx";
import { Pot, bowlGeometry, obstacleGeometry, throwGeometry } from "./models";
import { F, Runner, resetRunnerMaterials } from "./runner";
import { Particles } from "./particles";
import { Sound } from "./sound";
import { World } from "./world";

/*
 * One phone's race.
 *
 * This phone is the only judge of its own runner: it moves it, decides what
 * it hit, and says when it is cooked. Everybody else's runner is drawn from
 * what their phone last said, carried forward at the speed they were going.
 */

export type Racer = { id: string; name: string; color: string; lane: number; lines?: RunLines };

export type Msg =
  | { e: "s"; l: number; d: number; v: number; k: number; y: number; f: number }
  | { e: "t"; id: string; a: number; b: number; k: ItemKind }
  | { e: "r"; id: string; b: number; h: 0 | 1 | 2 }
  | { e: "o"; l: number; d: number };

export type Hud = {
  t: number;
  dist: number;
  pot: number;
  gap: number;
  place: number;
  turbo: number;
  turboOn: boolean;
  items: ItemKind[];
  racers: { id: string; lane: number; dist: number; out: boolean; flags: number; side: -1 | 0 | 1 }[];
  /** What is being done to me right now. */
  status: { kind: ItemKind | "crash"; left: number; of: number } | null;
  incoming: { kind: ItemKind; from: string } | null;
  out: boolean;
  won: boolean;
  watching: string | null;
  feed: { id: number; text: string; icon: ItemKind | "pot" | null }[];
};

type Options = {
  mount: HTMLElement;
  seed: number;
  startAt: number;
  /** Where to pick up from, if this phone reloaded halfway through. */
  metres: number;
  now: () => number;
  me: string;
  racers: Racer[];
  gone: string[];
  sound: Sound;
  send: (m: Msg) => void;
  onHud: (h: Hud) => void;
  onOut: (metres: number) => void;
};

type Remote = Racer & { dist: number; aim: number; speed: number; x: number; k: number; y: number; vy: number; flags: number; heard: number; out: boolean; runner: Runner };
type Flight = { id: string; kind: ItemKind; from: number; to: number; tracks: number[]; t: number; dur: number; mesh: THREE.Object3D | null; start: THREE.Vector3 };

const FLIGHT = 1.45;
const HIT: Partial<Record<ItemKind, number>> = { beer: 2.6, cat: 1.9, joint: 6.5, syrup: 3.6, chilli: 5, raki: 3.8, soap: 1, nargile: 3 };
const BEHIND = 12;
const AHEAD = 185;
const clamp = THREE.MathUtils.clamp;

export class Engine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(76, 0.5, 0.3, 1200);
  private world: World;
  private pot = new Pot();
  private fx = new Particles();
  private maps: LaneMap[];
  private meshes = new Map<ObstacleKind, THREE.InstancedMesh>();
  private bowls: THREE.InstancedMesh;
  private discs = new Map<ItemKind, THREE.InstancedMesh>();
  private rings: THREE.Mesh[] = [];
  private flyers: Partial<Record<ItemKind, THREE.Mesh>> = {};
  private runner: Runner;
  private remotes: Remote[];
  private flights: Flight[] = [];
  private raf = 0;
  private last = 0;
  private clock = 0;
  private hudAt = 0;
  private sentAt = 0;
  private ro: ResizeObserver;
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  private post: { target: THREE.WebGLRenderTarget; scene: THREE.Scene; cam: THREE.OrthographicCamera; mat: THREE.ShaderMaterial };
  private trip = 0;
  private quality = 2;
  private slow = 0;

  /* my runner */
  private lane: number;
  private dist = 0;
  private speed = 0;
  private track = 1;
  private prevTrack = 1;
  private x = 0;
  private y = 0;
  private vy = 0;
  private lean = 0;
  private slide = 0;
  private stun: { kind: ItemKind | "crash"; left: number; of: number } | null = null;
  private fxT = { coffee: 0, carpet: 0, joint: 0, chilli: 0, raki: 0, syrup: 0, nargile: 0, smoke: 0, safe: 0, bump: 0 };
  private shield = false;
  private meter = 35;
  private turboHeld = false;
  private items: ItemKind[] = [];
  private broken = new Set<number>();
  private taken = new Set<number>();
  private out = false;
  private won = false;
  private outAt = 0;
  private shake = 0;
  private count = 99;
  private feed: Hud["feed"] = [];
  private feedId = 0;
  private puffAt = 0;
  private look = new THREE.Vector3(0, 1, -10);
  private watch: Remote | null = null;

  constructor(private o: Options) {
    const me = o.racers.find((r) => r.id === o.me)!;
    this.lane = me.lane;
    this.x = trackX(me.lane, 1);
    this.dist = o.metres;
    this.fxT.safe = o.metres > 0 ? 2 : 0;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className = "run-canvas";
    o.mount.appendChild(this.renderer.domElement);

    this.world = new World();
    this.scene.fog = this.world.fog;
    this.scene.add(this.world.group, this.pot.group, this.fx.points);

    this.maps = Array.from({ length: LANES }, (_, l) => buildLane(o.seed, l));
    const solid = worldMaterial();
    for (const kind of Object.keys(OBSTACLES) as ObstacleKind[]) {
      const m = new THREE.InstancedMesh(obstacleGeometry(kind), solid, 60);
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.meshes.set(kind, m);
      this.scene.add(m);
    }
    this.bowls = new THREE.InstancedMesh(bowlGeometry(), solid, 260);
    this.bowls.frustumCulled = false;
    this.scene.add(this.bowls);
    for (const kind of ITEM_KINDS) {
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 1.5), bend(new THREE.MeshBasicMaterial({ map: this.discTexture(kind), transparent: true, alphaTest: 0.05, fog: false, toneMapped: false }), "disc"), 40);
      m.frustumCulled = false;
      m.renderOrder = 4;
      this.discs.set(kind, m);
      this.scene.add(m);
    }
    for (const kind of ["beer", "cat", "syrup", "chilli"] as ItemKind[]) this.flyers[kind] = new THREE.Mesh(throwGeometry(kind), solid);

    const ringTex = canvasTexture(128, 128, (c) => {
      c.translate(64, 64);
      c.fillStyle = "rgba(255,40,60,0.28)";
      c.beginPath();
      c.arc(0, 0, 54, 0, 7);
      c.fill();
      c.strokeStyle = "#ff2f45";
      c.lineWidth = 9;
      c.beginPath();
      c.arc(0, 0, 54, 0, 7);
      c.stroke();
      c.strokeStyle = "#fff";
      c.lineWidth = 7;
      for (let i = 0; i < 4; i += 1) {
        c.rotate(Math.PI / 2);
        c.beginPath();
        c.moveTo(0, 26);
        c.lineTo(0, 58);
        c.stroke();
      }
    });
    for (let i = 0; i < 2; i += 1) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), bend(new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false, fog: false, toneMapped: false }), "ring"));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 3;
      this.rings.push(m);
      this.scene.add(m);
    }

    this.runner = new Runner(me.lane, me.color, null);
    this.scene.add(this.runner.root);
    this.remotes = o.racers.filter((r) => r.id !== o.me).map((r) => {
      const runner = new Runner(r.lane, r.color, r.name);
      this.scene.add(runner.root);
      return { ...r, dist: 0, aim: 0, speed: 0, x: trackX(r.lane, 1), k: 1, y: 0, vy: 0, flags: 0, heard: 0, out: o.gone.includes(r.id), runner };
    });
    // Came back to a race this phone is already out of.
    if (o.gone.includes(o.me)) {
      this.out = true;
      this.outAt = -10;
      this.dist = Math.max(0, potAt((o.now() - o.startAt) / 1000) - 30);
      this.runner.root.visible = false;
    }

    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 });
    const mat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { map: { value: target.texture }, k: { value: 0 }, t: U.uTime },
      vertexShader: "varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `uniform sampler2D map; uniform float k, t; varying vec2 u;
        vec3 hue(vec3 c, float a) { const vec3 w = vec3(0.57735); return c * cos(a) + cross(w, c) * sin(a) + w * dot(w, c) * (1.0 - cos(a)); }
        void main() {
          vec2 p = u - 0.5; float r = length(p);
          float a = k * 0.32 * sin(t * 1.3 - r * 5.0); p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
          p *= 1.0 - k * 0.09 * (1.0 + sin(t * 1.9 + r * 9.0));
          vec2 q = p + 0.5;
          q.x += k * (0.034 * sin(q.y * 9.0 + t * 2.7) + 0.013 * sin(q.y * 23.0 - t * 3.4));
          q.y += k * (0.024 * sin(q.x * 11.0 + t * 2.1) + 0.01 * cos(q.x * 27.0 + t * 2.9));
          vec2 s = p * k * 0.055;
          vec3 c = vec3(texture2D(map, q + s).r, texture2D(map, q).g, texture2D(map, q - s).b);
          vec3 echo = texture2D(map, (q - 0.5) * (0.9 - 0.05 * sin(t * 2.3)) + 0.5).rgb;
          c = mix(c, max(c, echo * 0.85), k * 0.6);
          c = mix(c, max(hue(c, sin(t * 0.9 + r * 5.0 + q.y * 3.0) * 1.9), 0.0), k * 0.72);
          vec3 rain = 0.5 + 0.5 * cos(t * 1.4 + r * 13.0 + vec3(0.0, 2.1, 4.2)); c += rain * k * 0.2 * smoothstep(0.1, 0.75, r);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const scene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    scene.add(quad);
    this.post = { target, scene, cam: new THREE.OrthographicCamera(), mat };

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(o.mount);
    this.resize();
    this.placeCamera(1, -99);
    // Compile everything now, during the countdown, and not at the first taxi.
    this.renderer.compile(this.scene, this.camera);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private discTexture(kind: ItemKind) {
    const group = ITEMS[kind].group;
    const tex = canvasTexture(256, 256, (c) => {
      c.translate(128, 128);
      c.fillStyle = GROUP_COLOR[group];
      c.strokeStyle = "#12051f";
      c.lineWidth = 9;
      c.beginPath();
      if (group === "bad") {
        // Bad ones have teeth, so nobody has to rely on the colour.
        for (let i = 0; i < 28; i += 1) {
          const a = (i / 28) * Math.PI * 2;
          const r = i % 2 ? 94 : 120;
          c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.closePath();
      } else c.arc(0, 0, 112, 0, 7);
      c.fill();
      c.stroke();
      c.fillStyle = group === "bad" ? "#4a0d24" : group === "good" ? "#0f4a3a" : "#3b1d6b";
      c.beginPath();
      c.arc(0, 0, 84, 0, 7);
      c.fill();
    });
    const img = new Image();
    img.onload = () => {
      const c = (tex.image as HTMLCanvasElement).getContext("2d")!;
      c.drawImage(img, -66, -66, 132, 132);
      tex.needsUpdate = true;
    };
    img.src = iconUrl(kind);
    return tex;
  }

  private resize() {
    const w = this.o.mount.clientWidth || 1;
    const h = this.o.mount.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.quality));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 76 : 58;
    this.camera.updateProjectionMatrix();
    const px = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.target.setSize(px.x, px.y);
    this.fx.resize(px.y, this.camera.fov);
  }

  /* --- controls ---------------------------------------------------------- */

  private get free() {
    return !this.out && !this.won && !this.stun && this.clock > 0;
  }

  steer(dir: -1 | 1) {
    if (this.out || this.won || this.stun) return;
    const flip = this.fxT.chilli > 0 || this.fxT.raki > 0 ? -1 : 1;
    const to = clamp(this.track + dir * flip, 0, 2);
    if (to === this.track) return;
    this.prevTrack = this.track;
    this.track = to;
    this.o.sound.play("slide");
  }

  jump() {
    if (!this.free || this.y > 0.05 || this.fxT.carpet > 0) return;
    const T = this.airTime();
    this.vy = (4 * 1.45) / T;
    this.y = 0.06;
    this.slide = 0;
    this.o.sound.play("jump");
  }

  duck() {
    if (!this.free || this.fxT.carpet > 0) return;
    if (this.y > 0.05) this.vy = -17;
    this.slide = 0.62;
    this.o.sound.play("slide");
  }

  /** The trivia was skipped, so the gun is sooner. */
  setStart(at: number) {
    this.o.startAt = at;
  }

  /** What the trivia earned: turbo for every point, a nazar for a clean sheet. */
  setBonus(points: number, all: boolean) {
    if (this.clock > 0) return;
    this.meter = Math.min(100, 35 + points * 13);
    this.shield = all;
  }

  setTurbo(on: boolean) {
    if (on && !this.turboHeld && this.meter > 4 && this.free) this.o.sound.play("boost");
    this.turboHeld = on;
  }

  /** Throws whatever is in hand at another lane. */
  throwAt(lane: number) {
    if (!this.free || !this.items.length) return;
    const to = this.remotes.find((r) => r.lane === lane && !r.out);
    if (!to) return;
    const kind = this.items.shift()!;
    const id = `${this.lane}-${Math.floor(this.clock * 1000)}`;
    const go = () => {
      if (this.out) return;
      this.o.send({ e: "t", id, a: this.lane, b: lane, k: kind });
      this.launch(id, this.lane, lane, kind);
      this.o.sound.play(kind === "joint" ? "smoke" : kind === "cat" ? "cat" : "throw");
    };
    if (kind === "joint") {
      this.fxT.smoke = 0.8;
      setTimeout(go, 650);
    } else go();
    this.pushHud(true);
  }

  private airTime() {
    return 0.72 - 0.14 * clamp((paceAt(this.clock) - 13) / 11, 0, 1);
  }

  /* --- the others --------------------------------------------------------- */

  receive(m: Msg) {
    if (!m || typeof m !== "object") return;
    if (m.e === "s") {
      const r = this.remotes.find((x) => x.lane === m.l);
      if (!r || r.out || ![m.d, m.v, m.k, m.y, m.f].every(Number.isFinite)) return;
      const fresh = !r.heard;
      r.aim = m.d;
      r.speed = clamp(m.v, 0, 60);
      r.k = clamp(m.k, 0, 2);
      r.flags = m.f;
      if (m.y > 0.2 && r.y < 0.1 && !(m.f & F.carpet)) r.vy = (4 * 1.45) / this.airTime();
      r.heard = this.clock;
      if (fresh || Math.abs(r.dist - r.aim) > 25) r.dist = r.aim;
    } else if (m.e === "t") {
      if (this.thrown.has(m.id) || !isThrowable(m.k) || m.a === this.lane) return;
      if (!this.o.racers.some((x) => x.lane === m.a) || !this.o.racers.some((x) => x.lane === m.b)) return;
      this.launch(m.id, m.a, m.b, m.k);
      if (m.b === this.lane && !this.out) {
        this.o.sound.play("incoming");
        buzz(60);
      }
    } else if (m.e === "r") {
      const f = this.thrown.get(m.id);
      const who = this.nameOf(m.b);
      if (!f) return;
      const { kind, from: by } = f;
      this.tell(m.h === 1 ? hitLine(kind, by === this.lane ? "You" : this.nameOf(by), who) : m.h === 2 ? `${who}'s nazar blocked it` : `${who} dodged it`, kind);
    } else if (m.e === "o") this.cook(m.l, Number(m.d) || 0);
  }

  /** Every throw of the race: the answer to one often comes after it has landed. */
  private thrown = new Map<string, { kind: ItemKind; from: number }>();

  /** The server's word on who is out, for a phone whose goodbye never came. */
  setGone(ids: string[]) {
    for (const id of ids) {
      const r = this.remotes.find((x) => x.id === id);
      if (r && !r.out) this.cook(r.lane, r.dist);
      if (id === this.o.me && !this.out) this.lose(false);
    }
  }

  setWinner(id: string | null) {
    if (id === this.o.me && !this.out && !this.won) {
      this.won = true;
      this.stun = null;
      this.o.sound.play("win");
      this.tell("You are the last one standing", "pot");
      buzz([80, 60, 80, 60, 200]);
    } else if (id) {
      const r = this.remotes.find((x) => x.id === id);
      if (r) {
        r.flags = F.win;
        r.speed = 0;
        r.aim = r.dist;
      }
    }
    this.pushHud(true);
  }

  private cook(lane: number, d: number) {
    const r = this.remotes.find((x) => x.lane === lane);
    if (!r || r.out) return;
    r.out = true;
    if (Math.abs(d - r.dist) < 30) r.dist = d;
    r.speed = 0;
    r.flags = F.cooked;
    const first = this.remotes.filter((x) => x.out).length === 1 && !this.out;
    this.tell((first && r.lines?.first) || r.lines?.out || `${r.name} got cooked`, "pot");
    this.fx.burst(r.x, 0.8, -r.dist, 40, [0xffc93d, 0xfff3d0, 0xff8a3d], 8, { life: 1.1 });
  }

  private nameOf(lane: number) {
    if (lane === this.lane) return "you";
    return this.o.racers.find((r) => r.lane === lane)?.name ?? "Someone";
  }

  private tell(text: string, icon: Hud["feed"][number]["icon"]) {
    const id = (this.feedId += 1);
    this.feed = [...this.feed.slice(-2), { id, text: text[0].toUpperCase() + text.slice(1), icon }];
    setTimeout(() => {
      this.feed = this.feed.filter((f) => f.id !== id);
    }, 3200);
  }

  /* --- throwing ----------------------------------------------------------- */

  private launch(id: string, from: number, to: number, kind: ItemKind) {
    this.thrown.set(id, { kind, from });
    const mine = to === this.lane;
    const r = this.remotes.find((x) => x.lane === to);
    const aim = mine ? this.track : Math.round(r?.k ?? 1);
    const tracks = [aim];
    // A cloud is wider than a bottle: it takes the next track over as well.
    if (kind === "joint") tracks.push(aim === 1 ? (id.length % 2 ? 0 : 2) : 1);
    const src = from === this.lane ? this.runner.root.position : (this.remotes.find((x) => x.lane === from)?.runner.root.position ?? new THREE.Vector3());
    const mesh = this.flyers[kind]?.clone() ?? null;
    if (mesh) this.scene.add(mesh);
    this.flights.push({ id, kind, from, to, tracks, t: 0, dur: FLIGHT, mesh, start: new THREE.Vector3(src.x, 1.6, src.z) });
  }

  private fly(dt: number) {
    let ring = 0;
    for (const m of this.rings) m.visible = false;
    this.flights = this.flights.filter((f) => {
      f.t += dt;
      const p = Math.min(1, f.t / f.dur);
      const mine = f.to === this.lane;
      const r = this.remotes.find((x) => x.lane === f.to);
      const d = mine ? this.dist + this.speed * Math.max(0, f.dur - f.t) : (r?.dist ?? 0);
      const speed = mine ? this.speed : (r?.speed ?? 0);
      const tx = trackX(f.to, f.tracks[0]);
      const x = THREE.MathUtils.lerp(f.start.x, tx, p);
      f.start.z -= speed * dt * (1 - p);
      const z = THREE.MathUtils.lerp(f.start.z, -d, p * p * (3 - 2 * p));
      const y = 1.6 * (1 - p) + 0.4 + Math.sin(p * Math.PI) * (f.kind === "cat" ? 2 : 4.4);
      if (f.mesh) {
        f.mesh.position.set(x, y, z);
        f.mesh.scale.setScalar(1.7);
        if (f.kind === "cat") f.mesh.rotation.set(Math.sin(p * 9) * 0.3, p * 3, 0);
        else f.mesh.rotation.set(-p * 14, 0, p * 5);
        if (f.kind === "chilli") this.fx.emit({ x, y, z, size: 0.55, life: 0.35, color: 0xff7a1a, add: true, alpha: 0.8 });
        else this.fx.emit({ x, y, z, size: 0.3, life: 0.3, color: f.kind === "beer" ? 0xffd98a : 0xffe9b0, add: true, alpha: 0.45 });
      } else {
        for (const k of f.tracks) this.fx.smoke(THREE.MathUtils.lerp(f.start.x, trackX(f.to, k), p), 1.1 + Math.sin(p * Math.PI) * 1.4, z, 1, SMOKE, 0.9, { alpha: 0.5 });
      }
      if (mine && !this.out) for (const k of f.tracks) {
        const m = this.rings[ring];
        ring += 1;
        if (!m) break;
        m.visible = true;
        m.position.set(trackX(this.lane, k), 0.09, -d);
        m.rotation.z = this.time * 3;
        m.scale.setScalar(1.55 - p * 0.6 + Math.sin(this.time * 18) * 0.06);
      }
      if (p < 1) return true;
      if (f.mesh) this.scene.remove(f.mesh);
      this.land(f, tx, z);
      return false;
    });
  }

  private land(f: Flight, x: number, z: number) {
    const { fx } = this;
    if (f.kind === "beer") fx.burst(x, 0.3, z, 26, [0xffb31a, 0xffffff, 0xa86a1a], 6);
    if (f.kind === "syrup") fx.burst(x, 0.2, z, 26, [0xffc93d, 0xe8a33a, 0x5fc23c], 5, { size: 0.24 });
    if (f.kind === "chilli") fx.burst(x, 0.4, z, 30, [0xff3b1a, 0xffb020, 0xffe14d], 7, { add: true });
    if (f.kind === "cat") fx.burst(x, 0.6, z, 12, [0xff9d3b, 0xffffff], 3);
    if (f.kind === "joint") for (const k of f.tracks) fx.smoke(trackX(f.to, k), 1.2, z, 14, SMOKE, 1.8);
    const near = Math.abs(-z - this.dist) < 30;
    if (near) this.o.sound.play(f.kind === "beer" ? "smash" : f.kind === "cat" ? "cat" : f.kind === "joint" ? "smoke" : "splat");
    if (f.to !== this.lane || this.out || this.won) return;

    // Only the phone being thrown at can say whether it landed.
    const on = f.tracks.some((k) => Math.abs(this.x - trackX(this.lane, k)) < TRACK_W * 0.55);
    const over = this.y > 0.5 && f.kind !== "beer" && f.kind !== "joint";
    const by = this.nameOf(f.from);
    let h: 0 | 1 | 2 = 0;
    if (on && !over && this.fxT.safe <= 0 && !(this.fxT.carpet > 0 && f.kind !== "joint")) {
      if (this.shield) {
        h = 2;
        this.popShield();
        this.tell(`Your nazar blocked ${by}`, "nazar");
      } else {
        h = 1;
        this.suffer(f.kind);
        this.tell(hitLine(f.kind, by, "you"), f.kind);
      }
    } else this.tell("Dodged it", f.kind);
    this.o.send({ e: "r", id: f.id, b: this.lane, h });
  }

  private popShield() {
    this.shield = false;
    this.fxT.safe = 1;
    this.o.sound.play("shield");
    this.fx.burst(this.x, 1, -this.dist, 30, [0x4db8ff, 0xffffff, 0x1440c8], 7, { add: true });
  }

  /** Something bad happens to me. */
  private suffer(kind: ItemKind) {
    const len = HIT[kind] ?? 1;
    const { sound } = this.o;
    buzz(kind === "beer" || kind === "cat" || kind === "soap" ? [90, 40, 90] : 80);
    if (kind === "beer" || kind === "cat" || kind === "soap") {
      this.stun = { kind, left: len, of: len };
      this.slide = 0;
      sound.play(kind === "beer" ? "drink" : kind === "cat" ? "cat" : "bad");
      if (kind === "beer") this.shake = 0.3;
    } else {
      this.fxT[kind as "joint" | "syrup" | "chilli" | "raki" | "nargile"] = len;
      sound.play(kind === "joint" ? "smoke" : "bad");
    }
  }

  /* --- my own run --------------------------------------------------------- */

  private step(h: number) {
    const f = this.fxT;
    for (const k of Object.keys(f) as (keyof typeof f)[]) {
      const had = f[k] > 0;
      f[k] = Math.max(0, f[k] - h);
      if (k === "carpet" && had && !f[k]) f.safe = Math.max(f.safe, 1.1);
    }
    this.slide = Math.max(0, this.slide - h);
    if (this.stun && (this.stun.left -= h) <= 0) {
      this.stun = null;
      f.safe = Math.max(f.safe, 1.3);
    }

    let mult = 1;
    const turbo = this.turboHeld && this.meter > 0 && !this.stun;
    if (turbo) {
      mult += 0.38;
      this.meter = Math.max(0, this.meter - 27 * h);
    } else this.meter = Math.min(100, this.meter + 1.5 * h);
    if (f.coffee > 0) mult += 0.34;
    if (f.carpet > 0) mult += 0.16;
    if (f.syrup > 0) mult *= 0.6;
    if (f.nargile > 0) mult *= 0.68;
    const want = this.stun ? 0 : paceAt(this.clock) * mult;
    this.speed += (want - this.speed) * (1 - Math.exp(-h * (want < this.speed ? 7 : 3.4)));
    const was = this.dist;
    this.dist += this.speed * h;

    const sway = f.joint > 0 ? Math.sin(this.time * 2.2) * 0.22 : 0;
    const goal = trackX(this.lane, this.track) + sway;
    const px = this.x;
    this.x += (goal - this.x) * (1 - Math.exp(-h * 15));
    this.lean += (clamp((px - this.x) / h / 11, -0.5, 0.5) - this.lean) * (1 - Math.exp(-h * 14));

    if (f.carpet > 0) {
      this.y += (3.5 - this.y) * (1 - Math.exp(-h * 6));
      this.vy = 0;
    } else if (this.y > 0) {
      const T = this.airTime();
      this.vy -= ((8 * 1.45) / (T * T)) * h;
      this.y = Math.max(0, this.y + this.vy * h);
      if (this.y === 0) {
        this.vy = 0;
        this.fx.smoke(this.x, 0.15, -this.dist, 4, [0xd9c2a8], 0.6, { size: 0.3, life: 0.4, alpha: 0.35 });
      }
    }
    this.touch(was);
  }

  private touch(was: number) {
    const { obstacles, pickups, bowls } = this.maps[this.lane];
    const f = this.fxT;
    const nose = this.dist + 0.3;
    const flying = f.carpet > 0;

    if (!flying) for (const o of range(obstacles, this.dist - 14, this.dist + 3)) {
      if (this.broken.has(o.id)) continue;
      const { type, len } = OBSTACLES[o.kind];
      const z = obstacleZ(o, this.dist);
      if (nose < z || this.dist - 0.3 > z + len) continue;
      if (Math.abs(this.x - trackX(this.lane, o.track)) > 0.86) continue;
      if (type === "low" && this.y > 0.62) continue;
      if (type === "high" && this.slide > 0) continue;
      if (f.safe > 0) {
        this.smash(o);
        continue;
      }
      if (type === "full" && was + 0.3 > obstacleZ(o, was) + 0.4) {
        // Ran into its side: bounced back to where we came from.
        if (f.bump <= 0) {
          f.bump = 0.3;
          this.track = this.prevTrack;
          this.speed *= 0.72;
          this.shake = 0.35;
          this.o.sound.play("crash");
          buzz(40);
        }
        continue;
      }
      this.smash(o);
      if (this.shield) {
        this.popShield();
        continue;
      }
      this.shake = 0.8;
      this.o.sound.play("crash");
      buzz(120);
      const t = type === "full" ? 0.95 : 0.55;
      this.stun = { kind: "crash", left: t, of: t };
      this.speed *= type === "full" ? 0.05 : 0.4;
      this.slide = 0;
      break;
    }

    for (const b of range(bowls, this.dist - 1, this.dist + 5)) {
      if (this.taken.has(b.id)) continue;
      const near = flying ? 4 : Math.abs(this.x - trackX(this.lane, b.track)) < 0.8 && Math.abs(this.y + 0.6 - b.y) < 1.1 ? 0.6 : -99;
      if (b.z > this.dist + near) continue;
      this.taken.add(b.id);
      this.meter = Math.min(100, this.meter + 5);
      this.o.sound.play("bowl");
      this.fx.burst(trackX(this.lane, b.track), b.y, -b.z, 6, [0xffd24a, 0xfff6d6], 3, { size: 0.13, add: true });
    }

    if (!flying) for (const p of range(pickups, this.dist - 1, this.dist + 1.2)) {
      if (this.taken.has(p.id) || Math.abs(this.x - trackX(this.lane, p.track)) > 0.86 || this.y > 1.3) continue;
      this.taken.add(p.id);
      this.collect(p.kind);
    }
  }

  private smash(o: Obstacle) {
    this.broken.add(o.id);
    const z = -obstacleZ(o, this.dist);
    const x = trackX(this.lane, o.track);
    this.fx.burst(x, 0.8, z, 26, SHARDS[o.kind] ?? [0xb8895a, 0xe8d2ac, 0x7a4524], 7, { size: 0.22 });
    this.fx.smoke(x, 0.7, z, 6, [0xe8d6c0], 1.2, { size: 0.6, life: 0.6, alpha: 0.4 });
  }

  private collect(kind: ItemKind) {
    const { group, name } = ITEMS[kind];
    const col = group === "good" ? [0x5dff6b, 0xffffff] : group === "throw" ? [0xffd23d, 0xffffff] : [0xff3b4e, 0x4a0d24];
    this.fx.burst(this.x, 1, -this.dist - 0.5, 22, col, 6, { add: group !== "bad", size: 0.18 });
    if (group === "bad") {
      if (this.shield) return this.popShield();
      if (this.fxT.safe > 0) return;
      this.suffer(kind);
      return;
    }
    this.o.sound.play(kind === "coffee" || kind === "carpet" ? "boost" : kind === "nazar" ? "shield" : "pick");
    buzz(25);
    if (kind === "coffee") this.fxT.coffee = 4;
    else if (kind === "nazar") this.shield = true;
    else if (kind === "carpet") this.fxT.carpet = 4.5;
    else {
      if (this.items.length > 1) this.items.pop();
      this.items.push(kind);
    }
    if (kind === "nazar") this.tell(`${name}: ${ITEMS[kind].line}`, kind);
    this.pushHud(true);
  }

  private lose(report: boolean) {
    this.out = true;
    this.outAt = this.clock;
    this.stun = null;
    this.speed = 0;
    this.y = 0;
    this.trip = Math.min(this.trip, 0.4);
    this.fxT.joint = 0;
    this.shake = 1.2;
    this.o.sound.play("cooked");
    buzz([200, 60, 300]);
    this.fx.burst(this.x, 0.8, -this.dist, 60, [0xffc93d, 0xfff3d0, 0xff8a3d], 9, { life: 1.3 });
    this.o.send({ e: "o", l: this.lane, d: this.dist });
    if (report) this.o.onOut(this.dist);
    this.pushHud(true);
  }

  private flags() {
    const f = this.fxT;
    return (
      (this.slide > 0 && this.y < 0.3 ? F.slide : 0) |
      (this.stun?.kind === "beer" ? F.drink : 0) |
      (this.stun?.kind === "cat" ? F.pet : 0) |
      (this.stun?.kind === "crash" || this.stun?.kind === "soap" ? F.crash : 0) |
      (f.coffee > 0 || (this.turboHeld && this.meter > 0 && !this.stun) ? F.boost : 0) |
      (this.shield ? F.shield : 0) |
      (f.carpet > 0 ? F.carpet : 0) |
      (f.joint > 0 ? F.high : 0) |
      (f.smoke > 0 ? F.smoke : 0) |
      (f.syrup > 0 || f.nargile > 0 ? F.slow : 0) |
      (f.chilli > 0 || f.raki > 0 ? F.flip : 0) |
      (f.safe > 0 && !this.stun ? F.blink : 0) |
      (this.out ? F.cooked : 0) |
      (this.won ? F.win : 0)
    );
  }

  /* --- every frame --------------------------------------------------------- */

  private time = 0;
  private potLag = 0;

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const real = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    this.time += real;
    this.clock = (this.o.now() - this.o.startAt) / 1000;
    this.tune(real);

    const left = Math.ceil(-this.clock);
    if (left !== this.count) {
      if (left <= 3 && left > 0) this.o.sound.play("count");
      if (left === 0 && this.count === 1) this.o.sound.play("go");
      this.count = left;
    }

    if (!this.out && !this.won && this.clock > 0) {
      const n = Math.ceil(real / 0.0125);
      for (let i = 0; i < n && !this.out; i += 1) this.step(real / n);
      if (potAt(this.clock) >= this.dist - 0.2) this.lose(true);
    } else if (this.won) this.speed = 0;

    this.others(real);
    const pot = this.won ? Math.min(potAt(this.clock), this.dist - 14) : potAt(this.clock);
    // Drawn a step further back while it is breathing down my neck, so its rim
    // frames my runner and does not cover them. Once I am out it closes in.
    const hold = this.out || this.won || this.clock < 0 ? 0 : 2 * clamp(1 - (this.dist - pot) / 11, 0, 1);
    this.potLag += (hold - this.potLag) * (1 - Math.exp(-real * 10));
    this.pot.set(pot - this.potLag, this.time, this.watch?.x ?? this.x);
    if (this.clock > -1) this.steam(pot, real);
    this.fly(real);
    this.trail(real);

    const flags = this.flags();
    this.runner.pose(real, this.time, this.x, this.y, this.dist, this.speed, this.lean, flags);
    this.placeCamera(real, pot);
    const focus = this.watch ? this.watch.dist : this.dist;
    this.fill(focus);
    this.world.update(focus, Math.max(0, this.clock), this.time, this.camera);
    this.fx.update(real);
    for (const r of this.remotes) r.runner.faceTag(this.camera);

    const danger = this.out || this.won ? 0 : clamp(1 - (this.dist - pot) / 26, 0, 1);
    this.o.sound.mood(this.clock > 0 ? danger : 0, 1 + clamp(this.clock, 0, 110) * 0.0032, this.fxT.joint > 0);
    this.trip += ((this.fxT.joint > 0.6 && !this.out ? 1 : 0) - this.trip) * (1 - Math.exp(-real * 2.4));
    if (this.trip > 0.015) {
      this.post.mat.uniforms.k.value = this.trip * (this.calm ? 0.25 : 0.72);
      this.renderer.setRenderTarget(this.post.target);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.post.scene, this.post.cam);
    } else this.renderer.render(this.scene, this.camera);

    this.talk(now, flags);
    if (now - this.hudAt > 90) this.pushHud();
  };

  /** Drops detail on a phone that cannot keep up, and never raises it again. */
  private tune(real: number) {
    if (this.clock < 1 || real > 0.2) return;
    this.slow = this.slow * 0.97 + (real > 0.024 ? 0.03 : 0);
    if (this.slow < 0.6 || this.quality <= 0.8) return;
    this.slow = 0;
    this.quality = Math.min(this.quality, devicePixelRatio || 1) * 0.78;
    if (this.quality < 1.1 && this.renderer.shadowMap.enabled) {
      this.world.sun.castShadow = false;
    }
    this.resize();
  }

  /**
   * How often to say where we are. Every message goes to everybody, so the
   * traffic grows with the square of the room; this keeps five phones inside
   * the free realtime allowance of a hundred messages a second.
   */
  private talk(now: number, flags: number) {
    if (!this.remotes.length || this.out) return;
    const n = this.remotes.length + 1;
    if (now - this.sentAt < 1000 / Math.min(9, 82 / (n * n))) return;
    this.sentAt = now;
    this.o.send({ e: "s", l: this.lane, d: round(this.dist), v: round(this.speed), k: this.track, y: round(this.y), f: flags });
  }

  private others(dt: number) {
    for (const r of this.remotes) {
      if (!r.out && !(r.flags & F.win)) {
        if (this.clock - r.heard < 2.5) r.aim += r.speed * dt;
        r.dist += r.speed * dt * (this.clock - r.heard < 2.5 ? 1 : 0);
        r.dist += (r.aim - r.dist) * (1 - Math.exp(-dt * 6));
      }
      const goal = trackX(r.lane, r.k);
      const px = r.x;
      r.x += (goal - r.x) * (1 - Math.exp(-dt * 11));
      if (r.flags & F.carpet) r.y += (3.5 - r.y) * (1 - Math.exp(-dt * 6));
      else if (r.y > 0 || r.vy > 0) {
        const T = this.airTime();
        r.vy -= ((8 * 1.45) / (T * T)) * dt;
        r.y = Math.max(0, r.y + r.vy * dt);
        if (!r.y) r.vy = 0;
      }
      r.runner.pose(dt, this.time, r.x, r.y, r.dist, r.speed, clamp((px - r.x) / Math.max(dt, 0.001) / 11, -0.5, 0.5), r.flags);
      const far = r.dist - this.dist;
      r.runner.root.visible = far > -40 && far < 230;
    }
  }

  private trail(dt: number) {
    this.puffAt += dt;
    if (this.puffAt < 0.04) return;
    this.puffAt = 0;
    const mine = { x: this.x, y: this.y, dist: this.dist, speed: this.speed, flags: this.flags() };
    for (const r of [mine, ...this.remotes]) {
      const z = -r.dist;
      if (r.flags & F.cooked) continue;
      if (r.flags & F.boost) for (const s of [-0.13, 0.13]) this.fx.emit({ x: r.x + s, y: r.y + 0.18, z: z + 0.25, vz: 5, vy: 0.6, size: 0.42, life: 0.3, color: Math.random() < 0.5 ? 0xff7a1a : 0xffd23d, add: true, alpha: 0.9 });
      else if (r.speed > 8 && r.y < 0.05 && Math.random() < 0.4) this.fx.emit({ x: r.x, y: 0.12, z: z + 0.3, vy: 0.5, vz: 1.5, size: 0.25, grow: 1, life: 0.35, color: 0xd9bfa4, alpha: 0.25 });
      if (r.flags & F.high) this.fx.smoke(r.x, r.y + 1.75, z, 1, SMOKE, 0.5, { size: 0.35, alpha: 0.3 });
      if (r.flags & F.smoke) this.fx.smoke(r.x, r.y + 1.5, z - 0.5, 2, SMOKE, 0.4, { size: 0.4, alpha: 0.4, vz: -4 });
      if (r.flags & F.slow) this.fx.emit({ x: r.x, y: 0.1, z, vy: 0.7, size: 0.3, life: 0.4, color: 0xffc93d, alpha: 0.8 });
      if (r.flags & F.drink && Math.random() < 0.5) this.fx.emit({ x: r.x + 0.1, y: 1.6, z: z - 0.2, vx: (Math.random() - 0.5) * 2, vy: 1.5, size: 0.14, life: 0.5, color: 0xffffff, gravity: 8, alpha: 0.9 });
      if (r.flags & F.pet && Math.random() < 0.3) this.fx.emit({ x: r.x + 0.3, y: 0.9, z: z - 0.5, vy: 1.4, size: 0.25, life: 0.8, color: 0xff5e8e, alpha: 1 });
      if (r.flags & F.carpet) this.fx.emit({ x: r.x + (Math.random() - 0.5), y: r.y, z: z + 0.8, size: 0.26, life: 0.6, color: 0xffe14d, add: true });
    }
  }

  private steam(pot: number, dt: number) {
    if (Math.random() > dt * 40) return;
    const x = (Math.random() - 0.5) * 24;
    this.fx.emit({ x, y: 1 + Math.random() * 5, z: -pot - 0.4, vy: 1.6, vz: -7, size: 1.8, grow: 2.6, life: 1.2, color: 0xffe6cc, alpha: 0.24 });
    this.fx.emit({ x, y: 0.7, z: -pot - 0.6, vy: 4 + Math.random() * 4, vz: -9, vx: (Math.random() - 0.5) * 4, size: 0.24, life: 0.9, color: 0xffd24a, gravity: 15 });
  }

  /** Everyone's obstacles, in the stretch the camera can see. */
  private fill(focus: number) {
    const m = new THREE.Matrix4();
    const n = new Map<THREE.InstancedMesh, number>();
    const put = (mesh: THREE.InstancedMesh) => {
      const i = n.get(mesh) ?? 0;
      if (i >= mesh.instanceMatrix.count) return;
      mesh.setMatrixAt(i, m);
      n.set(mesh, i + 1);
    };
    const e = new THREE.Euler();
    for (let l = 0; l < LANES; l += 1) {
      const mine = l === this.lane;
      const owner = mine ? this.dist : (this.remotes.find((r) => r.lane === l)?.dist ?? focus);
      const map = this.maps[l];
      for (const o of range(map.obstacles, focus - BEHIND - 10, focus + AHEAD)) {
        if (mine && this.broken.has(o.id)) continue;
        const z = obstacleZ(o, owner);
        // Once I am past something in my own track it drops away, or a tram
        // would stand between the camera and my runner.
        const past = mine ? this.dist - z - OBSTACLES[o.kind].len - 0.2 : 0;
        const sink = past > 0 && Math.abs(this.x - trackX(l, o.track)) < 1.3 ? past * 1.8 : 0;
        if (sink > 3.5) continue;
        m.makeTranslation(trackX(l, o.track), -sink, -z);
        put(this.meshes.get(o.kind)!);
      }
      for (const b of range(map.bowls, focus - BEHIND, focus + 120)) {
        if (mine ? this.taken.has(b.id) : b.z < owner) continue;
        m.makeRotationY(this.time * 2.5 + b.id).setPosition(trackX(l, b.track), b.y + Math.sin(this.time * 4 + b.z) * 0.07, -b.z);
        put(this.bowls);
      }
      for (const p of range(map.pickups, focus - BEHIND, focus + 150)) {
        if (mine ? this.taken.has(p.id) : p.z < owner) continue;
        m.makeRotationFromEuler(e.set(0, Math.sin(this.time * 2.6 + p.id) * 0.5, 0)).setPosition(trackX(l, p.track), 1.1 + Math.sin(this.time * 3.4 + p.id) * 0.12, -p.z);
        put(this.discs.get(p.kind)!);
      }
    }
    for (const mesh of [...this.meshes.values(), this.bowls, ...this.discs.values()]) {
      mesh.count = n.get(mesh) ?? 0;
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private placeCamera(dt: number, pot: number) {
    const cam = this.camera;
    const want = new THREE.Vector3();
    const look = new THREE.Vector3();
    if (this.steady) cam.position.copy(this.steady);
    let ease = 1 - Math.exp(-dt * 9);
    const wide = cam.aspect > 1;
    this.watch = null;

    if (this.clock < 0 && !this.out) {
      // The line-up: from the front with the pot looming, then round behind.
      const k = THREE.MathUtils.smootherstep(this.clock, -3.6, -0.4);
      const a = Math.PI * (1 - k) + Math.sin(this.time * 0.5) * 0.12 * (1 - k);
      const r = THREE.MathUtils.lerp(wide ? 9 : 15, 7, k);
      const pack = this.o.racers.reduce((sum, x) => sum + laneX(x.lane), 0) / this.o.racers.length;
      const cx = THREE.MathUtils.lerp(pack * 0.6 + this.x * 0.4, this.x, k);
      want.set(cx + Math.sin(a) * r, THREE.MathUtils.lerp(2.6, 4, k), Math.cos(a) * r);
      look.set(cx, THREE.MathUtils.lerp(-0.9, 1.3, k), THREE.MathUtils.lerp(1, -7, k));
      ease = 1;
    } else if (this.out && this.clock - this.outAt < 2.6) {
      // Watch it roll over me.
      want.set(this.x * 0.8 + 1.5, 15, -this.dist - 9);
      look.set(this.x * 0.95, 0, -this.dist - 0.5);
      ease = 1 - Math.exp(-dt * 4);
    } else if (this.out) {
      const lead = this.remotes.filter((r) => !r.out).sort((a, b) => b.dist - a.dist)[0] ?? null;
      this.watch = lead;
      const x = lead ? lead.x : this.x;
      const d = lead ? lead.dist : this.dist;
      const won = lead && lead.flags & F.win;
      want.set(x * 0.85 + (won ? Math.sin(this.time * 0.6) * 5 : 0), 4.6, -d + (won ? -6 : 8.5));
      look.set(x, 1.2, -d + (won ? 0 : -6));
      if (Math.abs(cam.position.z - want.z) > 60) ease = 1;
      ease = Math.max(ease, 1 - Math.exp(-dt * 6));
    } else if (this.won) {
      const a = Math.PI + Math.sin(this.time * 0.5) * 0.7;
      want.set(this.x + Math.sin(a) * 5.5, 2, -this.dist + Math.cos(a) * 5.5);
      look.set(this.x, 1.3, -this.dist);
      ease = 1 - Math.exp(-dt * 3);
    } else {
      // Closer pot, higher camera, so you can see exactly how much trouble it is.
      const near = clamp(1 - (this.dist - pot) / 11, 0, 1) ** 1.25;
      const centre = laneX(this.lane);
      want.set(centre + (this.x - centre) * 0.72, 4.1 + this.y * 0.55 + near * 6.1, -this.dist + 7.2 - near * 4.6);
      look.set(centre + (this.x - centre) * 0.85, 1.25 + this.y * 0.6 - near * 1.1, -this.dist - 7 + near * 4);
      cam.position.z = want.z;
    }
    cam.position.lerp(want, ease);
    this.look.lerp(look, this.out && !this.watch ? ease : ease === 1 ? 1 : Math.max(ease, 0.35));
    if (!this.out && !this.won && this.clock > 0) this.look.z = look.z;
    this.shake = Math.max(0, this.shake - dt * 2);
    const rumble = this.clock > 0 && !this.out && !this.won ? clamp(1 - (this.dist - pot) / 16, 0, 1) * 0.1 : 0;
    const s = this.calm ? 0 : this.shake * 0.35 + rumble;
    const p = cam.position.clone();
    cam.position.x += Math.sin(this.time * 61) * s;
    cam.position.y += Math.sin(this.time * 53) * s;
    cam.up.set(Math.sin(this.time * 1.7) * 0.14 * this.trip, 1, 0);
    cam.lookAt(this.look);
    const fov = (cam.aspect < 1 ? 76 : 58) + clamp(this.speed / paceAt(Math.max(0, this.clock)) - 1, -0.2, 0.7) * 26;
    cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 6));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.steady = p;
  }

  /** Where the camera would be without the shake, which is only ever for one frame. */
  private steady: THREE.Vector3 | null = null;

  private pushHud(now = false) {
    this.hudAt = performance.now();
    const pot = potAt(this.clock);
    const v = new THREE.Vector3();
    const racers = [
      { id: this.o.me, lane: this.lane, dist: this.dist, out: this.out, flags: this.flags(), side: 0 as const },
      ...this.remotes.map((r) => {
        v.copy(r.runner.root.position).setY(1).project(this.camera);
        const off = !this.out && !this.won && !r.out && this.clock > 0 && Math.abs(r.dist - this.dist) < 14 && (Math.abs(v.x) > 0.96 || v.z > 1);
        return { id: r.id, lane: r.lane, dist: r.dist, out: r.out, flags: r.flags, side: (off ? Math.sign(r.lane - this.lane) : 0) as -1 | 0 | 1 };
      }),
    ];
    const f = this.fxT;
    const lasting = (["joint", "chilli", "raki", "syrup", "nargile", "carpet", "coffee"] as const).find((k) => f[k] > 0);
    const full: Record<string, number> = { ...HIT, carpet: 4.5, coffee: 4 };
    const inc = this.flights.find((x) => x.to === this.lane);
    this.o.onHud({
      t: this.clock,
      dist: this.dist,
      pot,
      gap: this.dist - pot,
      place: 1 + this.remotes.filter((r) => !r.out && r.dist > this.dist).length,
      turbo: this.meter,
      turboOn: this.turboHeld && this.meter > 0 && !this.stun,
      items: [...this.items],
      racers,
      status: this.out || this.won ? null : this.stun ? { ...this.stun } : lasting ? { kind: lasting, left: f[lasting], of: full[lasting] } : null,
      incoming: inc && !this.out && !this.won ? { kind: inc.kind, from: this.nameOf(inc.from) } : null,
      out: this.out,
      won: this.won,
      watching: this.watch?.name ?? null,
      feed: this.feed,
    });
    if (now) this.hudAt = 0;
  }

  get metres() {
    return Math.max(0, this.dist);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    disposeTree(this.scene);
    this.post.target.dispose();
    this.post.mat.dispose();
    resetRunnerMaterials();
    softDot().dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

const SMOKE = [0xb9f7a0, 0xe6ffe0, 0x9be08a, 0xd8c8ff];
const SHARDS: Partial<Record<ObstacleKind, number[]>> = {
  melons: [0xff4458, 0x2f8a3a, 0xff8090],
  fish: [0xeefaff, 0x8fb2c4, 0x2f7fb8],
  spices: [0xe2331f, 0xf5b81f, 0x6f9c2c],
  tea: [0xc4321a, 0xffffff, 0xe0a83e],
  laundry: [0xff5e8e, 0x3fd0d4, 0xffe14d],
  rugs: [0xa81733, 0xf2bd4a, 0x16407c],
  taxi: [0xffc21a, 0x24374a, 0xffffff],
  tram: [0xc4161c, 0xfff1d0, 0xffd35a],
  cart: [0xd8262a, 0xb5651d, 0xffd35a],
};

function hitLine(kind: ItemKind, by: string, who: string): string {
  switch (kind) {
    case "beer": return `${by} made ${who} drink a beer`;
    case "joint": return `${by} got ${who} high`;
    case "cat": return `${by}'s cat stopped ${who}`.replace("You's", "Your");
    case "syrup": return `${by} got ${who} stuck in syrup`;
    default: return `${by} fed ${who} a chilli`;
  }
}

/** The part of a sorted list between two distances. */
function* range<T extends { z: number }>(list: T[], from: number, to: number): Generator<T> {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].z < from) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < list.length && list[i].z <= to; i += 1) yield list[i];
}

const round = (n: number) => Math.round(n * 100) / 100;

function buzz(p: number | number[]) {
  try {
    navigator.vibrate?.(p);
  } catch {
    // Not every phone can.
  }
}
