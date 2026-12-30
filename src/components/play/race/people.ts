import * as THREE from "three";
import { bodyOf, type Drive } from "./motion";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { SCALE, type Look } from "@/lib/play/race/cast";
import { MOODS, type Feeling, type Mood, type Muscle } from "@/lib/play/race/moods";
import { bendable, makePaint, Shape } from "./models";
import { flesh, grain } from "./post";
import { blend, frame, loadMoves, put, sample, stride, sway, type Frame, type Parts } from "./moves";
import { glowShell, makeVibe, type Vibe } from "./vibe";

/*
 * The people. Each is a skinned model in public/play/race: `id.glb` for the
 * dressing room, `id.run.glb` (a quarter of the weight) for the street.
 * They all share one skeleton, so one set of poses moves everybody.
 */

const BONES = ["hips", "spine", "chest", "neck", "head", "armL", "foreL", "handL", "armR", "foreR", "handR", "legL", "shinL", "footL", "legR", "shinR", "footR", "hair"] as const;
type Bone = (typeof BONES)[number];

export type Rig = {
  look: Look;
  root: THREE.Group;
  /** Resolves once there is somebody to see. */
  ready: Promise<void>;
  bones: Record<Bone, THREE.Object3D> | null;
  hipY: number;
  /** The meshes that can pull a face. */
  faces: THREE.Mesh[];
  /** How much of each expression is showing. */
  face: Record<string, number>;
  bottle: THREE.Mesh;
  joint: THREE.Mesh;
  /** What hangs in the air around them, if anything does. */
  vibe: Vibe | null;
  /** 0: hands loosely open. 1: fists. */
  fist: number;
  /** Whatever glows only when it has reason to. */
  glow: THREE.Object3D[];
  /** What the body was last asked to do. */
  drive?: Drive;
  dispose: () => void;
};

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<THREE.Group>>();

function dress(o: THREE.Object3D, look: Look) {
  const seen = new Set<THREE.Material>();
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    m.frustumCulled = false;
    const mat = m.material as THREE.MeshStandardMaterial;
    // Lashes, brows and lenses are too thin to throw a shadow worth drawing.
    m.castShadow = !mat.transparent;
    if (seen.has(mat)) return;
    seen.add(mat);
    if (mat.map) mat.map.anisotropy = 4;
    if (mat.name === "hair") mat.alphaToCoverage = true;
    if (mat.name === "eyes" && look.aura) {
      mat.emissive.set(look.aura);
      mat.emissiveIntensity = 0.9;
      mat.emissiveMap = mat.map;
    }
    // Hair is flat cards, some facing away: a rim light would set it on fire.
    if (mat.name === "hair" || mat.transparent) {
      bendable(mat, mat.name === "hair" ? thick : undefined);
      return;
    }
    const skin = mat.name === "skin";
    bendable(mat, skin ? (s) => {
      grain(s, 170, 0.0006, 0.05);
      flesh(s);
      rim(s);
    } : (s) => {
      grain(s, 120, 0.0016, 0.12);
      rim(s);
    });
  });
}

/** Seen from afar, fine strands blur into something see-through. This gives them their body back. */
function thick(s: THREE.WebGLProgramParametersWithUniforms) {
  s.fragmentShader = s.fragmentShader.replace(
    "#include <map_fragment>",
    `#include <map_fragment>
     #ifdef USE_MAP
       vec2 texel = vMapUv * vec2(textureSize(map, 0));
       vec2 gx = dFdx(texel), gy = dFdy(texel);
       float far = max(0.0, 0.5 * log2(max(dot(gx, gx), dot(gy, gy))));
       diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + far * 0.55));
     #endif`,
  ).replace(
    "#include <opaque_fragment>",
    // A sunset turns blonde to ginger. Hair keeps most of its own colour whatever the light.
    `{ float lit = dot(outgoingLight, vec3(.3, .59, .11)) / max(.02, dot(diffuseColor.rgb, vec3(.3, .59, .11))); outgoingLight = mix(outgoingLight, diffuseColor.rgb * lit * vec3(1., .97, .9), .62); }
     #include <opaque_fragment>`,
  );
}

/** The light that catches an edge. */
function rim(s: THREE.WebGLProgramParametersWithUniforms) {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
         float rim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.5);
         totalEmissiveRadiance += rim * vec3(0.30, 0.15, 0.22) * (0.25 + diffuseColor.rgb);`,
      );
}

/** Fetches somebody, once. Call it early and they are there when needed. */
export function fetchPerson(look: Look, fine: boolean): Promise<THREE.Group> {
  const url = `/play/race/${look.id}${fine ? "" : ".run"}.glb`;
  let p = cache.get(url);
  if (!p) {
    p = loader.loadAsync(url).catch(() => loader.loadAsync(url)).then((g) => {
      dress(g.scene, look);
      return g.scene;
    });
    cache.set(url, p);
    // A dropped connection is not for ever: the next ask tries again.
    p.catch(() => cache.delete(url));
  }
  return p;
}

let spark: THREE.CanvasTexture | null = null;
function sparkle() {
  if (!spark) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, "rgba(255,255,255,1)");
    f.addColorStop(0.2, "rgba(255,255,255,.55)");
    f.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = f;
    g.fillRect(0, 0, 64, 64);
    spark = new THREE.CanvasTexture(c);
  }
  return spark;
}

const STILL = new THREE.Quaternion();

/**
 * Between every two bones sits a joint that turns half as far, and the skin at
 * the bend belongs to it. Without them shoulders and hips shear open.
 */
function halfway(body: THREE.Object3D) {
  body.traverse((o) => {
    if (!o.name.startsWith("mid_")) return;
    const bone = body.getObjectByName(o.name.slice(4));
    if (!bone) return;
    const base = o.updateMatrixWorld;
    o.updateMatrixWorld = function (this: THREE.Object3D) {
      this.quaternion.slerpQuaternions(STILL, bone.quaternion, 0.5);
      base.call(this, true);
    };
  });
}

export function buildRig(look: Look, { fine = false } = {}): Rig {
  const root = new THREE.Group();
  const paint = makePaint();
  const junk: { dispose(): void }[] = [paint];
  const prop = (s: Shape) => {
    const g = s.done();
    junk.push(g);
    const m = new THREE.Mesh(g, paint);
    m.frustumCulled = false;
    m.visible = false;
    return m;
  };
  const bottle = prop(new Shape().cyl(0.038, 0.038, 0.14, 0, 0, 0, 0x8a4b12, { glow: 0.12 }).cyl(0.014, 0.036, 0.07, 0, 0.1, 0, 0x8a4b12).cyl(0.016, 0.016, 0.06, 0, 0.15, 0, 0xffd23f).cyl(0.04, 0.04, 0.06, 0, 0, 0, 0xfff1c9));
  const joint = prop(new Shape().cyl(0.008, 0.006, 0.1, 0, 0, 0.05, 0xfff6e2, { rx: Math.PI / 2 }).ball(0.012, 0, 0, 0.105, 0xff5a1f, { glow: 3 }));
  let alive = true;
  const vibe = makeVibe(look);
  if (vibe) {
    junk.push(vibe);
    root.add(vibe.group);
  }

  const rig: Rig = {
    look, root, bones: null, hipY: 1, faces: [], face: {}, fist: 0, glow: [], bottle, joint, vibe, ready: Promise.resolve(),
    dispose: () => { alive = false; junk.forEach((j) => j.dispose()); },
  };
  rig.ready = Promise.all([fetchPerson(look, fine), loadMoves()]).then(([src]) => {
    if (!alive) return;
    const o = clone(src);
    // Modelled facing us in metres; the street runs away from us and is a little larger than life.
    o.rotation.y = Math.PI;
    o.scale.setScalar(SCALE);
    const bones = Object.fromEntries(BONES.map((b) => [b, o.getObjectByName(b)!])) as Record<Bone, THREE.Object3D>;
    rig.hipY = bones.hips.position.y;
    halfway(o);
    o.traverse((m) => { if (m instanceof THREE.Mesh && m.morphTargetDictionary) rig.faces.push(m); });
    bottle.position.set(-0.02, -0.09, 0.05);
    bottle.rotation.x = Math.PI / 2;
    bones.handR.add(bottle);
    joint.position.set(0.01, -0.12, 0.05);
    bones.handR.add(joint);
    if (look.hold === "watch") {
      const w = prop(
        new Shape()
          .cyl(0.052, 0.052, 0.018, 0, 0, 0, 0xffc94a, { rx: Math.PI / 2, glow: -0.9, seg: 24 })
          .cyl(0.044, 0.044, 0.004, 0, 0, -0.01, 0xfffaf0, { rx: Math.PI / 2, glow: 0.25, seg: 24 })
          .cyl(0.044, 0.044, 0.004, 0, 0, 0.01, 0xfffaf0, { rx: Math.PI / 2, glow: 0.25, seg: 24 })
          .box(0.005, 0.03, 0.003, 0, 0.012, 0.013, 0x111118, { r: 0 })
          .box(0.024, 0.005, 0.003, 0.01, 0, 0.013, 0x111118, { r: 0 })
          .ring(0.012, 0.004, 0, 0.066, 0, 0xffc94a, { glow: -0.9 }),
      );
      w.visible = true;
      // Lies in the palm, chain running along the fingers, so it goes wherever the hand goes.
      const { palm, face, along } = bones.handL.userData as Record<"palm" | "face" | "along", [number, number, number]>;
      const z = new THREE.Vector3(...face).normalize();
      const y = new THREE.Vector3(...along).addScaledVector(z, -z.dot(new THREE.Vector3(...along))).normalize();
      w.scale.setScalar(0.8);
      w.position.set(...palm).addScaledVector(z, 0.021);
      w.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
      bones.handL.add(w);
    }
    if (look.aura) {
      const e = bones.head.userData.eye as [number, number, number] | undefined;
      if (e) for (const side of [-1, 1]) {
        const m = new THREE.SpriteMaterial({ map: sparkle(), color: new THREE.Color(look.aura).multiplyScalar(1.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
        junk.push(m);
        const s = new THREE.Sprite(m);
        s.position.set(side * Math.abs(e[0]), e[1], e[2] + 0.035);
        s.scale.setScalar(0.085);
        bones.head.add(s);
        rig.glow.push(s);
      }
    }
    rig.bones = bones;
    root.add(o);
    if (look.aura) { const g = glowShell(o, look.aura); junk.push(g); rig.glow.push(...g.shells); }
  });
  // Whoever cares will look at `ready` themselves.
  rig.ready.catch(() => {});
  return rig;
}

/* --- the poses ------------------------------------------------------------------------ */

export type Pose = {
  mode: "run" | "slide" | "drink" | "caught" | "win" | "idle" | "arrested" | "pick";
  /** Where the feet are in their stride. */
  stride: number;
  air: number;
  spin: number;
  stumble: number;
  lean: number;
  smoking: boolean;
  time: number;
  mood?: Mood;
  /** Their mouth is moving. */
  talk?: boolean;
  /** Metres a second up, for the shape of a jump. */
  rise?: number;
  /** Metres a second over the ground. */
  pace?: number;
  /** 0 to 1: how little control they have over their own body. */
  limp?: number;
};

const MUSCLES: Muscle[] = ["blink", "smile", "open", "sad", "angry", "wow", "pain", "pout", "cocky"];

/** Pulls a face, and blinks now and then like anybody would. */
export function setFace(rig: Rig, mood: Mood, time: number, dt: number, talk = false) {
  const want: Partial<Record<Muscle, number>> = (MOODS[mood] as Feeling).face;
  const k = 1 - Math.exp(-dt * 11);
  // Everyone blinks to their own clock.
  const own = rig.look.id.charCodeAt(0) * 0.37 + rig.look.id.length;
  const t = (time + own) % (2.7 + (own % 1.6));
  const lid = t < 0.16 ? Math.sin((t / 0.16) * Math.PI) : 0;
  for (const m of MUSCLES) {
    let to = want[m] ?? 0;
    if (m === "open" && talk) to = Math.max(to, 0.15 + 0.5 * Math.abs(Math.sin(time * 13) * Math.sin(time * 5.3 + 1)));
    rig.face[m] = (rig.face[m] ?? 0) + (to - (rig.face[m] ?? 0)) * (m === "open" && talk ? Math.min(1, dt * 30) : k);
  }
  for (const f of rig.faces) {
    const at = f.morphTargetDictionary!;
    const w = f.morphTargetInfluences!;
    for (const m of MUSCLES) if (at[m] !== undefined) w[at[m]] = m === "blink" ? Math.min(1, Math.max(rig.face.blink, lid)) : rig.face[m];
    if (at.fist !== undefined) w[at.fist] += (rig.fist - w[at.fist]) * Math.min(1, dt * 18);
  }
}

const ease = (a: number, b: number, k: number) => a + (b - a) * k;

/*
 * Angles are written for somebody facing down the street: positive swings a
 * limb forward. [shoulder or hip, elbow or knee], left then right.
 */
export function setPose(rig: Rig, p: Pose, dt: number) {
  const b = rig.bones;
  const k = 1 - Math.exp(-dt * 16);
  const s = Math.sin(p.stride);
  const c = Math.cos(p.stride);
  // The hips lead, the chest answers, the arms come after and the forearms last.
  const chest = Math.sin(p.stride - 0.22);
  const arm = Math.sin(p.stride - 0.38);
  const fore = Math.sin(p.stride - 0.85);
  // Highest between steps, lowest over the standing foot.
  let up = Math.cos(p.stride * 2) * 0.034 - 0.045;
  let bow = 0.2 + Math.cos(p.stride * 2 - 0.5) * 0.035;
  let roll = -p.lean * 0.22;
  let twist = chest * 0.26;
  let pelvis = -s * 0.17;
  let list = c * 0.07;
  let legs = [s * 0.92 + 0.12, -s * 0.92 + 0.12];
  let knees = [-Math.max(0, c) * 1.5 - 0.22, -Math.max(0, -c) * 1.5 - 0.22];
  let feet = [-Math.max(0, -s) * 0.55 + 0.1, -Math.max(0, s) * 0.55 + 0.1];
  let arms = [-arm * 0.88 - 0.1, arm * 0.88 - 0.1];
  let elbows = [1.45 - fore * 0.38, 1.45 + fore * 0.38];
  let out = [0.06, 0.06];
  let nod = -0.12;
  let tilt = 0;
  let rootX = 0;
  let rootY = 0;
  let hair = 0.22 + Math.abs(fore) * 0.12;
  const breath = Math.sin(p.time * 2.4);

  if (p.mode !== "run" || p.air > 0.05) pelvis = list = 0;
  if (p.mode === "slide") {
    rootX = 1.22; rootY = 0.24; up = 0; bow = 0.25; twist = 0.15; hair = 0.1;
    legs = [0.12, 0.5]; knees = [-0.08, -1.25]; feet = [0.2, 0]; arms = [-0.7, 0.9]; elbows = [0.2, 0.7]; out = [0.5, 0.45]; nod = 0.65;
  } else if (p.mode === "drink") {
    up = Math.sin(p.time * 9) * 0.008 - 0.005; bow = -0.14; twist = -0.1; hair = 0;
    legs = [0.1, -0.1]; knees = [-0.08, -0.08]; feet = [0, 0]; arms = [0.05, 1.3]; elbows = [0.25, 1.95]; out = [0.1, -0.12]; nod = -0.38;
  } else if (p.mode === "caught") {
    up = -0.01; bow = 0; twist = 0; hair = 0;
    legs = [0.05, -0.05]; knees = [-0.08, -0.08]; feet = [0, 0]; nod = -0.05; out = [0.3, 0.3];
    arms = [2.75 + Math.sin(p.time * 14) * 0.05, 2.75 - Math.sin(p.time * 14) * 0.05]; elbows = [0.35, 0.35];
  } else if (p.mode === "arrested") {
    up = -0.01; bow = 0.3; twist = 0; hair = 0;
    legs = [0, 0]; knees = [-0.05, -0.05]; feet = [0, 0]; arms = [-0.55, -0.55]; elbows = [0.45, 0.45]; out = [-0.14, -0.14]; nod = 0.45;
  } else if (p.mode === "win") {
    const hop = Math.abs(Math.sin(p.time * 6));
    rootY = hop * 0.4; up = 0; bow = 0; twist = Math.sin(p.time * 6) * 0.15; hair = hop * 0.2;
    legs = [0.3 * hop, -0.3 * hop]; knees = [-0.6 * hop - 0.05, -0.6 * hop - 0.05]; feet = [-0.4 * hop, -0.4 * hop]; nod = -0.12; out = [0.35, 0.35];
    arms = [2.7 + Math.sin(p.time * 12) * 0.2, 2.7 - Math.sin(p.time * 12) * 0.2]; elbows = [0.4, 0.4];
  } else if (p.mode === "pick") {
    const h = PICKS[rig.look.id]?.hands?.(p.time);
    up = 0; bow = 0; twist = 0; roll = 0; hair = 0; legs = [0.05, -0.05]; knees = [-0.06, -0.06]; feet = [0, 0]; arms = [0, 0]; elbows = [0.25, 0.25]; out = [0.06, 0.06]; nod = 0;
    if (h) { arms = h.arms ?? arms; elbows = h.elbows ?? elbows; out = h.out ?? out; nod = h.nod ?? 0; tilt = h.tilt ?? 0; bow = h.bow ?? 0; rootY = h.up ?? 0; }
  } else if (p.mode === "idle") {
    up = breath * 0.004 - 0.004; bow = 0; twist = Math.sin(p.time * 0.9) * 0.05; roll = Math.sin(p.time * 1.2) * 0.02; hair = Math.sin(p.time * 1.7) * 0.02;
    legs = [0.05, -0.05]; knees = [-0.06, -0.06]; feet = [0, 0]; arms = [breath * 0.03, -breath * 0.03]; elbows = [0.22, 0.22]; out = [0.05, 0.05]; nod = Math.sin(p.time * 1.2) * 0.04; tilt = Math.sin(p.time * 0.8) * 0.04;
    if (rig.look.glamour) {
      // One hand on the hip. Obviously.
      out = [0.05, 0.62]; elbows = [0.2, 0.95]; arms = [breath * 0.03, -0.25]; roll = -0.03; tilt = 0.09 + Math.sin(p.time * 0.8) * 0.03; twist = 0.12;
    }
    if (rig.look.aura) { nod = 0.14; tilt = 0.06; }
  } else if (p.air > 0.05) {
    // Drives up, opens out and floats, then reaches for the ground.
    const rise = p.rise ?? 0;
    const g = Math.max(0, rise), h = 1 - Math.abs(rise), d = Math.max(0, -rise);
    const by = (a: number, b: number, e: number) => a * g + b * h + e * d;
    legs = [by(1.35, 1.2, 0.75), by(-0.65, -0.5, 0.15)]; knees = [by(-1.5, -1.0, -0.3), by(-0.5, -1.05, -0.45)]; feet = [by(-0.1, -0.3, 0.2), by(-0.7, -0.6, 0)];
    arms = [by(1.9, 1.35, 0.7), by(-0.6, 0.5, 0.9)]; elbows = [by(0.9, 0.5, 0.7), by(1.1, 0.6, 0.7)]; out = [by(0.25, 0.85, 0.6), by(0.25, 0.9, 0.6)]; bow = by(0.02, 0.16, 0.3); twist = by(-0.3, -0.12, 0); hair = by(-0.3, 0.2, 0.5); nod = by(-0.25, -0.1, 0.12);
  }
  if (p.stumble > 0) {
    const w = Math.sin(p.time * 22);
    bow += Math.sin(p.stumble * 7) * 0.35 + 0.25;
    arms = [1.5 + w * 0.7, 1.5 - w * 0.7]; elbows = [0.4, 0.4]; out = [0.7, 0.7];
  }
  if (p.smoking && p.mode === "run") { arms[1] = 1.25; elbows[1] = 2; out[1] = -0.1; nod = -0.2; }
  if (rig.look.sad && (p.mode === "idle" || p.mode === "run") && !p.smoking) nod += 0.2;
  // The watch stays up where everyone can see it, whatever else is going on.
  if (rig.look.hold && p.mode !== "pick" && p.mode !== "arrested" && p.mode !== "caught") { arms[0] = (p.mode === "idle" ? 0.55 : 0.9) + Math.sin(p.time * 5) * 0.04; elbows[0] = 1.6; out[0] = 0.02; }
  if (rig.look.thumb && p.mode === "idle") { arms[1] = 0.45 + breath * 0.03; elbows[1] = 1.65; }
  // Whatever they feel goes through the whole body.
  const mood = p.mood ?? "calm";
  const f: Feeling = MOODS[mood];
  const still = p.mode === "run" || p.mode === "idle";
  const swing = f.sway ? Math.sin(p.time * (f.pace ?? 2)) * f.sway : 0;
  const shiver = f.shake ? Math.sin(p.time * 47) * f.shake : 0;
  if (p.mode !== "slide") {
    bow += (f.bow ?? 0) * (still ? 1 : 0.5);
    nod += f.nod ?? 0;
    tilt += (f.tilt ?? 0) + swing * 0.7;
    roll += swing + shiver * 0.5;
    twist += shiver;
    if (still) {
      out = [out[0] + (f.out ?? 0), out[1] + (f.out ?? 0)];
      arms = [arms[0] + (f.arms ?? 0), arms[1] + (f.arms ?? 0)];
    }
  }
  rig.fist = p.mode === "run" ? 0.4 : rig.look.hold ? 0.6 : p.mode === "win" ? 0.5 : p.mode === "pick" && ["nada", "moses", "pleeboo"].includes(rig.look.id) ? 0.95 : 0;
  setFace(rig, mood, p.time, dt, p.talk);
  if (p.spin) { arms = [1.4, 1.4]; elbows = [0.15, 0.15]; out = [1.2, 1.2]; }

  rig.root.rotation.x = ease(rig.root.rotation.x, rootX, k);
  rig.root.userData.y = ease(rig.root.userData.y ?? 0, rootY, k);
  rig.root.rotation.y = p.spin;
  rig.bottle.visible = p.mode === "drink";
  rig.joint.visible = p.smoking;
  if (!b) return;

  // The model faces the other way inside the root, so x and z turn backwards.
  // These are only what is wanted: the Body in motion.ts decides how they get there.
  const to = (o: THREE.Object3D, x: number, y = 0, z = 0) => o.rotation.set(x, y, z);
  const hips = pelvis || -twist * 0.45;
  b.hips.position.y = rig.hipY + up;
  to(b.hips, 0, hips, list);
  // The chest undoes what the hips did and turns the other way; the head undoes both and looks ahead.
  to(b.spine, bow * 0.5, twist * 0.6 - hips * 0.5, -roll * 0.6 - list * 0.7);
  to(b.chest, bow * 0.5, twist * 0.7 - hips * 0.5, -roll * 0.4 - list * 0.5);
  to(b.neck, nod * 0.4 - bow * 0.3, -twist * 0.6, list * 0.1);
  to(b.head, nod * 0.6 - bow * 0.5, -twist * 0.7, tilt + list * 0.1);
  to(b.hair, hair);
  to(b.armL, -arms[0], 0, out[0]);
  to(b.armR, -arms[1], 0, -out[1]);
  to(b.foreL, -elbows[0]);
  to(b.foreR, -elbows[1]);
  to(b.legL, -legs[0]);
  to(b.legR, -legs[1]);
  to(b.shinL, -knees[0]);
  to(b.shinR, -knees[1]);
  to(b.footL, -feet[0]);
  to(b.footR, -feet[1]);

  const running = p.mode === "run" && p.air <= 0.05;
  const real = recorded(rig, p);
  if (real) {
    // Feelings go on top of the recording, a little at each joint.
    const lift = still ? 1 : 0.5;
    b.spine.rotateX((f.bow ?? 0) * 0.4 * lift);
    b.chest.rotateX((f.bow ?? 0) * 0.4 * lift).rotateZ(-roll * 0.5 + swing * 0.3);
    b.head.rotateX((f.nod ?? 0) + (rig.look.sad && still ? 0.16 : 0)).rotateZ((f.tilt ?? 0) + swing * 0.5);
  }
  rig.drive = {
    dt, air: p.air, limp: p.limp,
    key: `${p.mode}${p.mode === "pick" && PICKS[rig.look.id] ? takeAt(PICKS[rig.look.id].go, p.time)[0] : ""}${p.air > 0.05}${p.stumble > 0}${p.smoking}${p.spin !== 0}${mood}`,
    ...(real ? { down: real.down, hip: off } : {}),
    feet: real && p.air <= 0.05 ? "real" : running ? "gait" : p.mode === "slide" || p.mode === "win" ? "free" : "plant",
    gait: { phase: p.stride, high: 0.42 },
  };
}

const now = frame(), next = frame(), off = new THREE.Vector3();
/** What each of them does with themselves when nothing is going on. */
const WAITS: Record<string, string> = { lilichka: "w_grace", jakho: "w_strong", pleeboo: "w_strong", time: "w_easy", nada: "w_easy", moses: "w_easy", assel: "w_grace", mujahid: "cry", saddy: "teach", aasiya: "w_grace" };
const WAVES: Record<string, string> = { mujahid: "w_easy", jakho: "flex", pleeboo: "happy", moses: "laugh", time: "flex" };

/** Finds the recording for what they are doing and puts it on. Null when there is none, and the pose stands as written. */
function recorded(rig: Rig, p: Pose): Frame | null {
  const own = p.time + rig.look.id.length * 1.7 + rig.look.id.charCodeAt(1);
  if (p.spin) return null;
  // A hand with something in it keeps to its own business.
  const held = rig.look.hold ? 0 : 1;
  if (p.mode === "run" && p.air > 0.05) {
    // Up on the way up, down on the way down.
    if (!sample("leap", 0.5 - (p.rise ?? 0) * 0.42, now, rig.look.id.length % 2 === 0)) return null;
    now.hip.set(0, now.hip.y * 0.25 + 0.72, 0);
    put(rig, now, { armL: held * 0.8, armR: p.smoking ? 0 : 0.8 }, off);
    return now;
  }
  if (p.mode === "run") {
    const phase = (p.stride - Math.PI / 2) / (2 * Math.PI);
    const v = p.pace ?? 15, tall = rig.look.tall / 1.8;
    const cycle = (v * 2 * Math.PI) / cadence(v);
    if (!sample("run", stride("run", phase, cycle, tall), now)) return null;
    if (sample("sprint", stride("sprint", phase, cycle, tall), next)) {
      const fast = Math.max(0, Math.min(1, (v - 11) / 9)) * (p.stumble > 0 ? 0 : 1);
      const down = fast > 0.5 ? [...next.down] as [boolean, boolean] : [...now.down] as [boolean, boolean];
      blend(now, next, fast);
      now.down = down;
    }
    const arms = p.stumble > 0 ? 0.25 : 1;
    put(rig, now, { armL: held * arms, armR: p.smoking ? 0 : arms, trunk: p.stumble > 0 ? 0.5 : 1, head: 0.7 }, off);
    return now;
  }
  if (p.mode === "pick") {
    const k = PICKS[rig.look.id];
    if (!k) return null;
    // Through the recordings one after the other, each at its own speed.
    const [i, t] = takeAt(k.go, p.time);
    const g = k.go[i];
    if (!sample(g.clip, g.a + (g.b - g.a) * Math.min(1, t / g.s), now, g.flip)) return null;
    put(rig, now, { head: 0.8, ...g.parts }, off);
    off.multiplyScalar(0.35);
    return now;
  }
  if (p.mode === "idle" || p.mode === "win") {
    const name = p.mode === "win" ? WAVES[rig.look.id] ?? "happy" : WAITS[rig.look.id] ?? "w_easy";
    if (!sample(name, sway(name, own, p.mode === "win" ? 1.25 : 1), now)) return null;
    const free = rig.look.thumb && p.mode === "idle" ? 0 : 1;
    put(rig, now, { armL: held, armR: free, head: 0.7 }, off);
    return now;
  }
  if (p.mode === "caught" || p.mode === "arrested" || p.mode === "drink") {
    if (!sample("w_easy", sway("w_easy", own), now)) return null;
    put(rig, now, { armL: p.mode === "drink" ? held : 0, armR: 0, trunk: 0.5, head: 0 }, off);
    return now;
  }
  return null;
}
type Take = { clip: string; a: number; b: number; s: number; flip?: boolean; parts?: Parts };
const takeAt = (go: Take[], t: number): [number, number] => { let i = 0; while (i < go.length - 1 && t > go[i].s) { t -= go[i].s; i += 1; } return [i, t]; };
type Hands = { arms?: [number, number]; elbows?: [number, number]; out?: [number, number]; nod?: number; tilt?: number; bow?: number; up?: number };
const rise = (a: number, b: number, t: number) => { const v = Math.max(0, Math.min(1, (t - a) / (b - a))); return v * v * (3 - 2 * v); };
const NONE: Parts = { armL: 0, armR: 0 };
/*
 * The selection animation: what each of them does the moment they are chosen.
 * Nobody shares one.
 */
export const PICKS: Record<string, { s: number; mood: Mood; turn?: number; go: Take[]; hands?: (t: number) => Hands }> = {
  // One slow turn, hair and all, and a hand on the hip.
  lilichka: { s: 2.6, mood: "proud", turn: 2 * Math.PI, go: [{ clip: "w_grace", a: 0.1, b: 0.7, s: 2.6, parts: { armR: 0, armL: 0.2 } }], hands: (t) => ({ arms: [2.3 * rise(0.2, 0.8, t) * (1 - rise(1.5, 2.1, t)), -0.25], elbows: [1.9 * rise(0.2, 0.8, t) + 0.2, 0.95], out: [0.45, 0.62], tilt: 0.12, nod: -0.06 }) },
  // Leaves the ground without moving a muscle. Arms crossed.
  jakho: { s: 2.6, mood: "smug", go: [{ clip: "w_strong", a: 0.1, b: 0.4, s: 2.6, parts: { armL: 0, armR: 0, head: 0, trunk: 0.3 } }], hands: (t) => ({ arms: [0.5, 0.42], elbows: [1.55, 1.6], out: [-0.5, -0.5], nod: 0.3 - 0.42 * rise(0.9, 1.4, t), up: 0.24 * rise(0.2, 1.1, t) * (1 - rise(2, 2.55, t)) }) },
  // Camera up: this is going in the vlog.
  pleeboo: { s: 2.4, mood: "happy", go: [{ clip: "happy", a: 0.05, b: 0.5, s: 2.4, parts: { ...NONE, trunk: 0.5, head: 0.2 } }], hands: (t) => { const u = rise(0.1, 0.55, t), v = rise(0.5, 0.8, t); return { arms: [2.5 * v, 1.45 * u], elbows: [0.7 + 0.45 * Math.sin(t * 13) * v, 0.45], out: [0.35 * v + 0.06, 0.12], tilt: -0.14 * u, nod: -0.05 }; } },
  // Shadow boxing.
  nada: { s: 1.9, mood: "fierce", go: [{ clip: "jab", a: 0.1, b: 1, s: 0.32 }, { clip: "cross", a: 0, b: 1, s: 0.42 }, { clip: "jab", a: 0.1, b: 1, s: 0.3 }, { clip: "hay", a: 0, b: 0.95, s: 0.8 }] },
  // Looks at the watch. Looks at you.
  time: { s: 2.4, mood: "proud", go: [{ clip: "w_easy", a: 0, b: 0.6, s: 2.4, parts: { ...NONE, head: 0.2, trunk: 0.6 } }], hands: (t) => ({ arms: [0.35 + 1.1 * rise(0.15, 0.6, t), 1.5 * rise(1.3, 1.6, t)], elbows: [1.2, 1.4 - 1.2 * rise(1.3, 1.6, t)], out: [0, 0.05], nod: 0.35 * rise(0.2, 0.5, t) * (1 - rise(1.15, 1.35, t)), tilt: 0.1 * rise(1.3, 1.6, t) }) },
  // One kick that arrives well above most people's heads.
  moses: { s: 2, mood: "smug", go: [{ clip: "g_kick", a: 0.3, b: 0.9, s: 0.45 }, { clip: "front", a: 0, b: 1, s: 0.85 }, { clip: "g_kick", a: 0.6, b: 0.2, s: 0.7 }] },
  // Fist in palm, a bow. Ni hao.
  assel: { s: 2.3, mood: "happy", go: [{ clip: "g_up", a: 0, b: 0.6, s: 2.3, parts: { ...NONE, trunk: 0.2, head: 0 } }], hands: (t) => { const b = rise(0.5, 0.95, t) * (1 - rise(1.35, 1.8, t)); return { arms: [0.6, 0.6], elbows: [1.5, 1.5], out: [-0.42, -0.42], bow: b * 0.75, nod: b * 0.3 }; } },
  // Kicks at nothing in particular.
  mujahid: { s: 2.4, mood: "sad", go: [{ clip: "cry", a: 0.2, b: 0.45, s: 1 }, { clip: "low", a: 0, b: 1, s: 0.75, parts: { head: 0.4 } }, { clip: "w_easy", a: 0.2, b: 0.4, s: 0.65, parts: { head: 0.3 } }], hands: () => ({ nod: 0.4 }) },
  // Begins the lecture.
  saddy: { s: 2.6, mood: "proud", go: [{ clip: "teach", a: 0.03, b: 0.85, s: 2.6 }] },
  // Claws out, then as if nothing had happened.
  aasiya: { s: 1.9, mood: "fierce", go: [{ clip: "swat", a: 0, b: 0.9, s: 0.45 }, { clip: "swat", a: 0, b: 0.9, s: 0.45, flip: true }, { clip: "w_grace", a: 0.3, b: 0.5, s: 1 }] },
};

/** Steps, as radians a second: quicker feet the faster they go. */
export const cadence = (v: number) => 7 + v * 0.4;

/** Once the root is where it belongs: feet on the ground, weight, and what was knocked loose. */
export function moveBody(rig: Rig) {
  if (rig.drive) bodyOf(rig).tick(rig.drive);
}
