import * as THREE from "three";
import { SCALE } from "@/lib/play/race/cast";
import type { Rig } from "./people";

/*
 * What makes a pose into a body. Both games write the pose they want onto the
 * bones, then hand the rig to its Body, which in this order:
 *
 *   carries momentum from the last pose into this one (inertialization),
 *   leans with acceleration and lets loose parts trail behind (overlap),
 *   puts the feet on the ground and keeps them there (gait, locking, stride
 *   warping), sinks the hips after a landing, reaches with a hand if asked,
 *   and, when somebody is knocked about, gives the body to physics while its
 *   muscles still try for the pose (active ragdoll).
 *
 * All of it is worked out in world space with plain arrays, once per frame.
 */

const V = THREE.Vector3;
const Qt = THREE.Quaternion;
type Vec = THREE.Vector3;
type Quat = THREE.Quaternion;

const NAMES = ["hips", "spine", "chest", "neck", "head", "armL", "foreL", "handL", "armR", "foreR", "handR", "legL", "shinL", "footL", "legR", "shinR", "footR", "hair"] as const;
export type Part = (typeof NAMES)[number];
const at = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<Part, number>;
const UP = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15, 4];
const N = NAMES.length;

/** How long each part takes to forget what it was doing: the core first, the ends last. */
const FORGET = NAMES.map((n) => (/hips|spine|leg/.test(n) ? 0.045 : /chest|shin|foot/.test(n) ? 0.055 : /arm|neck/.test(n) ? 0.065 : /fore|head/.test(n) ? 0.08 : 0.11));
/** Loose parts: how stiff, how damped, and how much the body's own acceleration drags them. */
const LOOSE: Partial<Record<Part, [number, number, number]>> = {
  spine: [210, 20, 0.05], chest: [190, 18, 0.07], neck: [170, 15, 0.1], head: [150, 13, 0.14],
  armL: [170, 19, 0.07], armR: [170, 19, 0.07], foreL: [170, 18, 0.06], foreR: [170, 18, 0.06], handL: [240, 24, 0.05], handR: [240, 24, 0.05], hair: [95, 7, 0.55],
};
const LOOSE_AT = Object.entries(LOOSE).map(([n, v]) => [at[n as Part], ...v!] as const);

/* The ragdoll: joints as weights, bones as rods, and a few braces to keep the trunk a trunk. */
const JOINTS: Part[] = ["hips", "chest", "neck", "head", "armL", "foreL", "handL", "armR", "foreR", "handR", "legL", "shinL", "footL", "legR", "shinR", "footR"];
const J = Object.fromEntries(JOINTS.map((n, i) => [n, i])) as Record<string, number>;
const RODS: [Part, Part][] = [
  ["hips", "chest"], ["chest", "neck"], ["neck", "head"], ["chest", "head"], ["armL", "foreL"], ["foreL", "handL"], ["armR", "foreR"], ["foreR", "handR"], ["legL", "shinL"], ["shinL", "footL"], ["legR", "shinR"], ["shinR", "footR"],
  ["hips", "legL"], ["hips", "legR"], ["legL", "legR"], ["chest", "armL"], ["chest", "armR"], ["neck", "armL"], ["neck", "armR"], ["armL", "armR"], ["armL", "legL"], ["armR", "legR"], ["armL", "legR"], ["armR", "legL"], ["chest", "legL"], ["chest", "legR"],
];
/** Elbows and knees do not fold flat, and legs do not pass through each other. */
const KEEP: [Part, Part, number][] = [["armL", "handL", 0.2], ["armR", "handR", 0.2], ["legL", "footL", 0.34], ["legR", "footR", 0.34], ["shinL", "shinR", 0.17], ["footL", "footR", 0.15], ["head", "armL", 0.2], ["head", "armR", 0.2]];
const GIRTH = JOINTS.map((n) => ({ hips: 0.13, chest: 0.15, neck: 0.1, head: 0.13 } as Record<string, number>)[n] ?? (/leg/.test(n) ? 0.1 : 0.06));

export type Gait = {
  /** Radians, a full turn is two steps; the left foot lands at a quarter turn. */
  phase: number;
  /** How high the feet come through, as a share of a leg. */
  high: number;
};
export type Drive = {
  dt: number;
  /** Changes whenever the body starts doing something else. */
  key: string;
  /** Off the ground, and how fast up. */
  air: number;
  /** "real": as recorded, each foot held for as long as `down` says it is on the ground.
   *  "gait": walking or running by the clock. "stand": still, both soles flat, balanced. "plant": standing, stepping only when it must. "free": as posed. */
  feet: "gait" | "plant" | "free" | "real" | "stand";
  /** How they stand: share of their natural width, toes out, one foot ahead, heels up. */
  stance?: { wide?: number; toe?: number; ahead?: number; heels?: number };
  /** The same as `reach`, in their own metres: x to their left, z ahead. */
  grab?: { part: "handL" | "handR"; to: [number, number, number]; w: number }[];
  down?: [boolean, boolean];
  /** Recorded, but standing about: nobody is pivoting on anything. */
  still?: boolean;
  /** How far the hips are from the middle of where they stand. */
  hip?: Vec;
  gait?: Gait;
  /** 0: in full control. 1: nothing holds them up. */
  limp?: number;
  /** Which way is up a hill of its own: how much to lean with speed changes. */
  lean?: number;
  /** A hand or foot that has somewhere to be: motion warping onto a real target. */
  reach?: { part: "handL" | "handR" | "footL" | "footR" | "foreL" | "foreR" | "shinL" | "shinR"; to: Vec; w: number }[];
};

type Foot = { pin: Vec; quat: Quat; held: boolean; from: Vec; step: number; dur: number; w: number; out: Vec; off: Vec; flat: number; lift: number; high: number; heel: number };
const foot = (): Foot => ({ pin: new V(), quat: new Qt(), held: false, from: new V(), step: 1, dur: 0.16, w: 0, out: new V(), off: new V(), flat: 0, lift: 0, high: 0, heel: 0 });

const a = new V(), b = new V(), c = new V(), d = new V(), e = new V(), ax = new V();
const q1 = new Qt(), q2 = new Qt(), q3 = new Qt();
const TURN = new Qt().setFromAxisAngle(new V(0, 1, 0), Math.PI);
const m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4();
const { sin, min, max, abs, exp, PI } = Math;
const clamp = (x: number, lo: number, hi: number) => max(lo, min(hi, x));
const soft = (x: number) => { const v = clamp(x, 0, 1); return v * v * (3 - 2 * v); };

/** Rotation as an axis times an angle, the short way round, and back. */
function toVec(q: Quat, out: Vec) {
  const s = q.w < 0 ? -1 : 1;
  const l = Math.hypot(q.x, q.y, q.z);
  if (l < 1e-6) return out.set(0, 0, 0);
  return out.set(q.x, q.y, q.z).multiplyScalar((s * 2 * Math.atan2(l, abs(q.w))) / l);
}
function toQuat(v: Vec, out: Quat) {
  const l = v.length();
  return l < 1e-6 ? out.identity() : out.setFromAxisAngle(ax.copy(v).multiplyScalar(1 / l), l);
}
/** A critically damped fall to nothing. */
function fade(x: Vec, v: Vec, half: number, dt: number) {
  const y = 1.386 / half;
  const k = exp(-y * dt);
  e.copy(x).multiplyScalar(y).add(v);
  x.addScaledVector(e, dt).multiplyScalar(k);
  v.addScaledVector(e, -y * dt).multiplyScalar(k);
}

export class Body {
  private pos: Vec[] = [];
  private loc: Quat[] = NAMES.map(() => new Qt());
  private last: Quat[] = NAMES.map(() => new Qt());
  private older: Quat[] = NAMES.map(() => new Qt());
  private off: Vec[] = NAMES.map(() => new V());
  private offV: Vec[] = NAMES.map(() => new V());
  private swing: Vec[] = NAMES.map(() => new V());
  private swingV: Vec[] = NAMES.map(() => new V());
  private W: Quat[] = NAMES.map(() => new Qt());
  private X: Vec[] = NAMES.map(() => new V());
  private feet = [foot(), foot()];
  private key = "";
  private fresh = true;
  private hipLast = new V();
  private hipOff = new V();
  private hipV = new V();
  private rootAt = new V();
  private rootQ = new Qt();
  private vel = new V();
  private acc = new V();
  private leanX = new V();
  private leanV = new V();
  private pull = new V();
  private yawRate = 0;
  private sink = 0;
  private sinkV = 0;
  private drop = 0;
  private wasAir = 0;
  private flew = 0;
  private fell = 0;
  // Physics.
  private limp = false;
  private p: Vec[] = JOINTS.map(() => new V());
  private pv: Vec[] = JOINTS.map(() => new V());
  private pWas: Vec[] = JOINTS.map(() => new V());
  private aim: Vec[] = JOINTS.map(() => new V());
  private aimWas: Vec[] = JOINTS.map(() => new V());
  private rods: number[] = [];

  constructor(private rig: Rig) {}

  get down() { return this.limp; }
  /** Metres a second, smoothed. */
  get speed() { return this.vel; }

  /** Something struck them: which part, which way, how hard. The rest of the body feels it a joint later. */
  hit(part: Part, dir: Vec, power: number) {
    const j = J[part] ?? 1;
    if (this.limp) this.pv.forEach((v, i) => v.addScaledVector(dir, power * (i === j ? 1 : 0.55)));
    let i = at[part];
    let k = power;
    // Down the chain towards the ground, weaker at every joint.
    while (i >= 0) {
      this.kick(i, dir, k * (i === at[part] ? 1.5 : 0.8));
      i = UP[i];
      k *= 0.62;
    }
    // And out to whatever hangs off it.
    for (const n of ["head", "armL", "armR", "foreL", "foreR", "hair"] as Part[]) if (n !== part) this.kick(at[n], dir, -power * 0.4);
  }
  private kick(i: number, dir: Vec, k: number) {
    // The parts all hang or stand along the body's own line, so a push turns them about up × push.
    const down = /arm|fore|hand|hair/.test(NAMES[i]) ? -1 : 1;
    this.swingV[i].add(a.set(dir.z, 0, -dir.x).multiplyScalar(k * down));
  }
  /** The ground they stand on is somewhere else now: everything remembered goes with it, so nothing jumps. */
  shift(dy: number) {
    this.rootAt.y += dy;
    for (const v of [...this.X, ...this.p, ...this.pWas, ...this.aim, ...this.aimWas]) v.y += dy;
    for (const f of this.feet) { f.held = false; f.w = 0; f.out.y += dy; }
  }
  /** Comes down, or gathers to go up. */
  crouch(v: number) { this.sinkV += v; }

  /** Everything after the pose. Call once a frame, with the root already where it belongs. */
  tick(g: Drive) {
    const B = this.rig.bones;
    if (!B) return;
    const dt = clamp(g.dt, 0.004, 0.05);
    const root = this.rig.root;
    // Put somewhere else altogether, for a new round: whatever they were in the middle of stayed behind.
    if (!this.fresh && Math.abs(root.position.x - this.rootAt.x) > 1.4) {
      this.fresh = true;
      this.limp = false;
      this.key = "!";
      for (const f of this.feet) { f.held = false; f.w = 0; f.step = 1; f.heel = f.lift = f.high = 0; f.off.set(0, 0, 0); }
      this.pv.forEach((v) => v.set(0, 0, 0));
    }
    if (!this.pos.length) NAMES.forEach((n) => this.pos.push(B[n].position.clone()));
    const hipY = B.hips.position.y;
    const hipAt = new V();

    /* --- how the whole of them is moving --- */
    if (this.fresh || a.copy(root.position).sub(this.rootAt).length() > 4) { this.rootAt.copy(root.position); this.rootQ.copy(root.quaternion); this.vel.set(0, 0, 0); this.feet.forEach((f) => { f.held = false; f.w = 0; }); this.limp = false; }
    a.copy(root.position).sub(this.rootAt).multiplyScalar(1 / dt);
    const ease = 1 - exp(-dt * 18);
    b.copy(this.vel);
    this.vel.lerp(a, ease);
    this.acc.lerp(b.subVectors(this.vel, b).multiplyScalar(1 / dt).clampLength(0, 60), 1 - exp(-dt * 14));
    toVec(q1.copy(this.rootQ).invert().premultiply(root.quaternion), c);
    this.yawRate += (c.length() / dt - this.yawRate) * 0.5;
    this.rootAt.copy(root.position);
    this.rootQ.copy(root.quaternion);

    /* --- inertialization: a new pose starts with the old one's momentum --- */
    const changed = g.key !== this.key;
    if (changed && !this.fresh) {
      // Picked up from where they really were, however the root has been turned since.
      q1.copy(root.quaternion).multiply(TURN).invert();
      this.last[0].copy(q1).multiply(this.W[0]);
      this.older[0].copy(this.last[0]);
      this.hipLast.copy(this.X[0]).sub(root.position).applyQuaternion(q1).multiplyScalar(1 / SCALE);
    }
    for (let i = 0; i < N; i += 1) {
      const want = this.loc[i].setFromEuler(B[NAMES[i]].rotation);
      if (changed && !this.fresh) {
        toVec(q1.copy(want).invert().premultiply(this.last[i]), this.off[i]);
        toVec(q1.copy(this.older[i]).invert().premultiply(this.last[i]), this.offV[i]).multiplyScalar(1 / dt).clampLength(0, 16);
      }
      fade(this.off[i], this.offV[i], FORGET[i], dt);
      want.premultiply(toQuat(this.off[i], q1));
      this.older[i].copy(this.last[i]);
      this.last[i].copy(want);
    }
    hipAt.set(this.pos[0].x + (g.hip?.x ?? 0), hipY, this.pos[0].z + (g.hip?.z ?? 0));
    if (changed && !this.fresh) { this.hipOff.subVectors(this.hipLast, hipAt); this.hipV.set(0, 0, 0); }
    fade(this.hipOff, this.hipV, 0.06, dt);
    this.hipLast.addVectors(hipAt, this.hipOff);
    this.key = g.key;

    /* --- hang time, landing, recovery --- */
    if (g.air > 0.05) { this.flew += dt; this.fell = max(this.fell * 0.9, -this.vel.y); }
    else if (this.wasAir > 0.05) { this.sinkV += clamp(1.1 + this.fell * 0.22, 0, 3.6); this.flew = this.fell = 0; }
    else this.flew = 0;
    this.wasAir = g.air;
    this.sinkV += (-190 * this.sink - 19 * this.sinkV) * dt;
    this.sink = clamp(this.sink + this.sinkV * dt, -0.07, 0.34);

    /* --- lean into it, and let the loose parts come after --- */
    q1.copy(root.quaternion).multiply(TURN).invert();
    const pull = this.pull.copy(this.acc).setY(this.acc.y * 0.5).applyQuaternion(q1);
    const lean = g.lean ?? 1;
    b.set(clamp(pull.z * 0.018, -0.24, 0.24) * lean, 0, clamp(-pull.x * 0.02, -0.26, 0.26) * lean);
    this.leanV.add(c.subVectors(b, this.leanX).multiplyScalar(90 * dt)).multiplyScalar(exp(-14 * dt));
    this.leanX.addScaledVector(this.leanV, dt);
    this.spin(0, this.leanX, 0.45);
    this.spin(1, this.leanX, 0.35);
    this.spin(2, this.leanX, 0.3);
    this.spin(3, this.leanX, -0.6);
    if (this.sink > 0.001) { a.set(this.sink * 1.5, 0, 0); this.spin(1, a, 0.7); this.spin(2, a, 0.4); this.spin(4, a, -0.7); }
    for (const [i, k, damp, drag] of LOOSE_AT) {
      const s = this.swing[i], v = this.swingV[i];
      const hang = /arm|fore|hand|hair/.test(NAMES[i]) ? -1 : 1;
      v.x += (-pull.z * drag * hang * 1.4 + pull.y * drag * 0.3) * dt * 6;
      v.z += pull.x * drag * hang * 1.4 * dt * 6;
      v.addScaledVector(s, -k * dt).multiplyScalar(exp(-damp * dt)).clampLength(0, 26);
      s.addScaledVector(v, dt).clampLength(0, i === at.hair ? 0.5 : i === at.handL || i === at.handR ? 0.2 : 0.4);
      this.loc[i].premultiply(toQuat(s, q1));
    }

    /* --- where that puts everything --- */
    this.hip.copy(this.hipLast);
    if (g.air <= 0.05) this.hip.y -= this.sink;
    this.solve();

    /* --- feet --- */
    if (g.limp === undefined || g.limp <= 0) this.stand(g, dt);
    this.mode = g.air > 0.16 || (this.yawRate > 7 && g.feet !== "stand") ? "free" : g.feet;
    for (const r of g.reach ?? []) if (r.w > 0.01 && !this.limp) {
      a.copy(this.X[at[r.part]]).lerp(r.to, r.w);
      if (r.part.startsWith("fore") || r.part.startsWith("shin")) this.point(at[r.part], a);
      else this.stretch(r.part as "handL", a);
    }

    if (!(g.limp && g.limp > 0) && !this.limp) for (const s of [0, 1]) this.joints(s, dt);

    /* --- physics --- */
    this.physics(g.limp ?? 0, dt);

    /* --- onto the bones --- */
    for (let i = 0; i < N; i += 1) {
      const bone = B[NAMES[i]];
      if (i === 0) bone.quaternion.copy(q1.copy(root.quaternion).multiply(TURN).invert().multiply(this.W[0]));
      else bone.quaternion.copy(q1.copy(this.W[UP[i]]).invert().multiply(this.W[i]));
    }
    a.copy(this.X[0]).sub(root.position).applyQuaternion(q1.copy(root.quaternion).multiply(TURN).invert()).multiplyScalar(1 / SCALE);
    B.hips.position.copy(a);
    this.fresh = false;
  }
  private hip = new V();

  private spin(i: number, v: Vec, k: number) {
    this.loc[i].premultiply(toQuat(d.copy(v).multiplyScalar(k), q1));
  }

  /** From joint angles to places in the world. */
  private solve() {
    const root = this.rig.root;
    q3.copy(root.quaternion).multiply(TURN);
    this.X[0].copy(this.hip).multiplyScalar(SCALE).applyQuaternion(q3).add(root.position);
    this.W[0].multiplyQuaternions(q3, this.loc[0]);
    for (let i = 1; i < N; i += 1) this.place(i);
  }
  private place(i: number) {
    const u = UP[i];
    this.X[i].copy(this.pos[i]).multiplyScalar(SCALE).applyQuaternion(this.W[u]).add(this.X[u]);
    this.W[i].multiplyQuaternions(this.W[u], this.loc[i]);
  }

  /** Two bones and a target: the middle joint keeps bending the way it already does. */
  private stretch(part: "handL" | "handR" | "footL" | "footR", to: Vec, real = false) {
    const k = at[part], j = UP[k], i = UP[j];
    const A = this.X[i], Bk = this.X[j], C = this.X[k];
    const l1 = Bk.distanceTo(A), l2 = C.distanceTo(Bk);
    b.subVectors(to, A);
    const far = clamp(b.length(), abs(l1 - l2) + 0.02, (l1 + l2) * 0.997);
    b.normalize();
    // Which way the joint points now, square to the line of the limb.
    c.subVectors(Bk, A);
    c.addScaledVector(b, -c.dot(b));
    // A straight leg bends at the front, an arm at the back.
    d.set(0, 0, /foot/.test(part) ? 1 : -1).applyQuaternion(this.W[0]);
    d.addScaledVector(b, -d.dot(b)).normalize();
    // Knees go forwards whatever the pose thought; elbows keep mostly to what they were doing.
    if (real) {
      c.addScaledVector(d, 0.04).normalize();
      // To the side at most. Never behind them.
      const k = c.dot(d);
      if (k < 0.12) c.addScaledVector(d, 0.12 - k).normalize();
    }
    else if (/foot/.test(part)) c.normalize().multiplyScalar(0.25).add(d).normalize();
    else c.addScaledVector(d, 0.05).normalize();
    const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far);
    const out = Math.sqrt(max(0, l1 * l1 - along * along));
    const knee = d.copy(A).addScaledVector(b, along).addScaledVector(c, out);
    const end = e.copy(A).addScaledVector(b, far);
    this.turn(i, a.subVectors(Bk, A), c.subVectors(knee, A));
    this.turn(j, a.subVectors(C, Bk), c.subVectors(end, knee));
    const keep = part.startsWith("foot");
    if (!keep) q2.copy(this.W[j]);
    Bk.copy(knee);
    C.copy(end);
    if (!keep) this.W[k].multiplyQuaternions(q2, this.loc[k]);
  }
  /** An elbow or a knee, brought to where it should land. What hangs off it comes along. */
  private point(j: number, to: Vec) {
    const i = UP[j], A = this.X[i], K = this.X[j];
    b.copy(K);
    c.subVectors(to, A).setLength(K.distanceTo(A));
    this.turn(i, d.subVectors(K, A), e.copy(c));
    K.addVectors(A, c);
    b.subVectors(K, b);
    for (let k = 0; k < N; k += 1) if (UP[k] === j) this.X[k].add(b);
  }
  private turn(i: number, from: Vec, to: Vec) {
    this.W[i].premultiply(q1.setFromUnitVectors(from.normalize(), to.normalize()));
  }

  /* --- on their own two feet ------------------------------------------------------------- */

  private stand(g: Drive, dt: number) {
    const P = this.pos;
    const leg = (P[at.shinL].length() + P[at.footL].length()) * SCALE;
    const ankle = max(0.03, (this.rig.hipY + P[at.legL].y) * SCALE - leg);
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const spinning = this.yawRate > 7;
    const ground = 0;
    // Somebody standing stays standing, however they are turned.
    const mode = g.air > 0.16 || (spinning && g.feet !== "stand") ? "free" : g.feet;
    let need = 0;
    const F = this.feet;
    const turned = ((g.gait?.phase ?? this.was) - this.was) / dt;
    if (turned >= 0 && turned < 60) this.pace += (turned - this.pace) * (this.pace ? 0.2 : 1);
    this.was = g.gait?.phase ?? this.was;
    if (mode === "real") { this.real(g, dt, ankle); return; }
    if (mode === "stand") need = this.still(g, dt, leg);
    const rate = this.pace;

    // The plan for each foot, before the hips are asked to make room for it.
    if (mode !== "stand") for (const s of [0, 1]) {
      const f = F[s];
      const I = s ? at.footR : at.footL;
      const hipAt = this.X[s ? at.legR : at.legL];
      const posed = this.X[I];
      let hold = 0;

      if (mode === "gait" && g.gait) {
        // How much ground one full cycle covers decides how far a planted foot travels under them.
        const cycle = rate > 0.5 ? (speed * 2 * PI) / rate : 0;
        const span = min(leg * 0.98, cycle * 0.62);
        const duty = cycle > 0.1 ? clamp(span / cycle, 0.13, 0.62) : 0.62;
        const u = ((((g.gait.phase - PI / 2) / (2 * PI) + s * 0.5) % 1) + 1) % 1;
        const fx = speed > 0.05 ? this.vel.x / speed : 0, fz = speed > 0.05 ? this.vel.z / speed : 0;
        const side = 0.6;
        a.copy(posed).sub(hipAt).setY(0);
        // Under the hip but for a little of its own width.
        const across = (hipAt.x - this.X[0].x) * -fz + (hipAt.z - this.X[0].z) * fx;
        const nx = this.X[0].x - fz * across * side, nz = this.X[0].z + fx * across * side;
        if (u < duty) {
          if (!f.held) { f.held = true; f.pin.set(nx + fx * span * 0.4, ground, nz + fz * span * 0.4); if (f.w > 0.6 && f.out.distanceTo(f.pin) < 0.5) f.pin.set(f.out.x, ground, f.out.z); }
          const roll = u / duty;
          // Heel down, over the ball, off the toe.
          f.out.set(f.pin.x, ground + ankle + soft((roll - 0.55) / 0.45) * 0.13, f.pin.z);
          this.sole(s, soft((roll - 0.5) / 0.5) * 0.75 - (1 - soft(roll / 0.25)) * 0.16);
          f.step = 1;
          f.quat.copy(this.W[I]);
          hold = 1;
        } else {
          if (f.held || f.step >= 1) { f.held = false; f.from.set(f.out.x - this.X[0].x, 0, f.out.z - this.X[0].z); f.step = 0; }
          const w = (u - duty) / (1 - duty);
          const gx = nx - this.X[0].x + fx * span * 0.44, gz = nz - this.X[0].z + fz * span * 0.44;
          const k = soft(w * 1.04);
          // The heel folds up behind before the knee drives through.
          const lift = sin(min(1, w * 1.12) ** 0.72 * PI) * leg * g.gait.high;
          f.out.set(this.X[0].x + f.from.x + (gx - f.from.x) * k, ground + ankle + max(0.13 * (1 - w * 3), 0) + max(0, lift), this.X[0].z + f.from.z + (gz - f.from.z) * k);
          this.sole(s, w < 0.45 ? 0.75 + sin((w / 0.45) * PI) * 0.6 : (1 - soft((w - 0.45) / 0.4)) * 0.75 - soft((w - 0.6) / 0.4) * 0.16);
        }
        f.w += (1 - f.w) * (1 - exp(-dt * 16));
      } else if (mode === "plant" && posed.y - ground < ankle + 0.1 + this.sink * 2) {
        const other = F[1 - s];
        a.copy(posed).setY(ground);
        if (!f.held) { f.held = true; f.step = 1; f.pin.copy(f.w > 0.5 ? b.copy(f.out).setY(ground) : a); f.quat.copy(this.W[I]); }
        const gap = Math.hypot(f.pin.x - a.x, f.pin.z - a.z);
        const twist = 2 * Math.acos(min(1, abs(f.quat.dot(this.W[I]))));
        // Stays put until it is really in the wrong place, and never both at once.
        if (f.step >= 1 && (gap > 0.13 || twist > 0.55) && (other.step >= 1 || gap > 0.42)) { f.step = 0; f.from.copy(f.pin); f.dur = clamp(0.2 - gap * 0.16, 0.08, 0.2); }
        if (f.step < 1) {
          f.step = min(1, f.step + dt / f.dur);
          const k = soft(f.step);
          f.out.copy(f.from).lerp(b.copy(a).addScaledVector(c.set(this.vel.x, 0, this.vel.z), f.dur * (1 - f.step) + 0.04), k);
          f.pin.copy(f.out).setY(ground);
          f.out.y = ground + ankle + sin(f.step * PI) * (0.05 + gap * 0.18);
          f.quat.slerp(this.W[I], k);
        } else f.out.set(f.pin.x, ground + ankle, f.pin.z);
        this.W[I].slerp(f.quat, f.w);
        hold = 1;
        f.w += (1 - f.w) * (1 - exp(-dt * 20));
      } else {
        f.held = false;
        f.step = 1;
        // Pushes off from where it stood for as long as the leg lasts.
        f.w = max(0, f.w - dt * (g.air > 0.05 ? 11 : 14));
        if (f.w <= 0) f.out.copy(posed);
      }
      if (hold) {
        const flat = Math.hypot(f.out.x - hipAt.x, f.out.z - hipAt.z);
        const top = f.out.y + Math.sqrt(max(0.02, (leg * 0.992) ** 2 - min(flat, leg * 0.93) ** 2));
        need = max(need, (hipAt.y - top) * f.w);
      }
    }

    // The hips come down to meet whichever foot is furthest away.
    this.drop += (clamp(need, 0, 0.32) - this.drop) * (1 - exp(-dt * (need > this.drop ? 34 : 12)));
    if (this.drop > 0.0005) for (let i = 0; i < N; i += 1) this.X[i].y -= this.drop;
    for (const s of [0, 1]) {
      const f = F[s];
      if (f.w <= 0.001) continue;
      const part = s ? "footR" : "footL";
      this.stretch(part, a.copy(this.X[at[part]]).lerp(f.out, f.w));
    }
  }
  /** Standing, as people stand: feet under the hips, flat, and turned out a little. */
  private still(g: Drive, dt: number, leg: number) {
    const P = this.pos, root = this.rig.root;
    const { wide = 1, toe = 0.16, ahead = 0, heels = 0 } = g.stance ?? {};
    const ankle = this.rig.hipY + P[at.legL].y + P[at.shinL].y + P[at.footL].y;
    let need = 0;
    for (const s of [0, 1]) {
      const f = this.feet[s];
      const [l, k, n] = s ? [at.legR, at.shinR, at.footR] : [at.legL, at.shinL, at.footL];
      // Where the sculptor put them is where they balance.
      b.set((P[0].x + P[l].x + P[k].x + P[n].x) * wide, ankle + sin(heels) * 0.13, P[0].z + P[l].z + P[k].z + P[n].z + (s ? -ahead : ahead) / 2);
      b.multiplyScalar(SCALE).applyQuaternion(q3.copy(root.quaternion).multiply(TURN)).add(root.position);
      if (this.mode !== "stand" || f.w < 1) { f.off.copy(f.w > 0.3 ? f.out : this.X[n]).sub(b); f.w = 1; }
      f.off.multiplyScalar(exp(-dt * 13));
      f.out.addVectors(b, f.off);
      f.held = false; f.step = 1;
      this.sole(s, heels, toe);
      const hip = this.X[l];
      const flat = Math.hypot(f.out.x - hip.x, f.out.z - hip.z);
      need = max(need, hip.y - f.out.y - Math.sqrt(max(0.02, (leg * 0.998) ** 2 - flat * flat)));
    }
    return need;
  }
  /** Recorded feet: pinned while they were on the ground, and let go of gently. */
  private real(g: Drive, dt: number, ankle: number) {
    for (const s of [0, 1]) {
      const f = this.feet[s];
      const I = s ? at.footR : at.footL;
      const posed = this.X[I];
      if (f.w > 0 && this.mode !== "real") f.off.subVectors(f.out, posed).multiplyScalar(f.w);
      else if (this.mode !== "real") f.off.set(0, 0, 0);
      const down = g.down?.[s] ?? false;
      const gap = Math.hypot(f.pin.x - posed.x, f.pin.z - posed.z);
      if (g.still) {
        // On guard, both feet are down. One at a time, and quickly, is how they move.
        if (f.step < 1) f.step = min(1, f.step + dt / 0.15);
        if (f.step >= 1 && !f.held) { f.held = true; f.pin.addVectors(posed, f.off); }
        else if (f.held && gap > 0.13 && (this.feet[1 - s].held || gap > 0.3)) { f.held = false; f.step = 0; }
      } else {
        f.step = 1;
        if (down && !f.held) { f.held = true; f.pin.addVectors(posed, f.off); }
        // The leg has run out, or they have been shoved: that foot has to move.
        if (f.held && (!down || gap > 0.3)) f.held = false;
      }
      if (f.held) { f.off.x = f.pin.x - posed.x; f.off.z = f.pin.z - posed.z; f.off.y *= exp(-dt * 20); }
      else f.off.multiplyScalar(exp(-dt * 13));
      f.w = 1;
      f.out.addVectors(posed, f.off);
      if (g.still) { f.lift += (sin(f.step * PI) * 0.06 - f.lift) * (1 - exp(-dt * 30)); f.high += (0 - f.high) * (1 - exp(-dt * 16)); f.out.y = ankle + f.lift + f.high; }
      else { f.high = max(0, f.out.y - ankle); f.lift = 0; }
      // A foot with weight on it lies flat. Skeletons differ, and theirs did not have our ankles.
      const sure = f.held || g.still;
      f.flat += ((sure ? 1 : 0) - f.flat) * (1 - exp(-dt * (sure ? 26 : 12)));
      a.set(0, 0, 1).applyQuaternion(this.W[I]);
      const tip = Math.asin(clamp(-a.y, -1, 1));
      let yaw = Math.atan2(a.x, a.z);
      if (g.still) {
        // Toes no further in than the hips point, nor out than an ankle goes.
        c.set(0, 0, 1).applyQuaternion(this.W[0]);
        const mid = Math.atan2(c.x, c.z);
        let rel = yaw - mid;
        rel = (Math.atan2(sin(rel), Math.cos(rel))) * (s ? -1 : 1);
        yaw = mid + clamp(rel, 0.05, 0.95) * (s ? -1 : 1);
      }
      q2.setFromEuler(eu.set(clamp(tip - (g.still ? 0.3 : 0.14), 0, g.still ? 0.35 : 1.2), yaw, 0, "YXZ"));
      this.W[I].slerp(q2, f.flat);
      // Neither heel nor toe goes through the floor.
      const toe = a.set(0, -ankle * 0.8, 0.13 * SCALE).applyQuaternion(this.W[I]).y;
      const heel = a.set(0, -ankle, -0.05 * SCALE).applyQuaternion(this.W[I]).y;
      f.out.y = max(f.out.y, -min(toe, heel));
      if (f.held) f.out.y += (max(ankle, -min(toe, heel)) - f.out.y) * 0.8;
      f.pin.y = 0;
      f.quat.copy(this.W[I]);
      this.stretch(s ? "footR" : "footL", b.copy(f.out), true);
    }
    this.drop *= exp(-dt * 12);
  }
  /**
   * The last word on every leg, whatever asked for it: a knee is a hinge that
   * folds one way, and an ankle only goes so far.
   */
  private joints(s: number, dt: number) {
    const [L, S, I] = s ? [at.legR, at.shinR, at.footR] : [at.legL, at.shinL, at.footL];
    this.hinge(L, S, I);
    const read = () => {
      eu.setFromQuaternion(q2.copy(this.W[S]).invert().multiply(this.W[I]), "XYZ");
      // Turned right over: whatever that was, it was not a foot.
      if (abs(eu.x) > 1.9) eu.set(0.2, 0, 0);
    };
    read();
    // Too far forward over a foot that is down: up comes the heel, as anybody's would.
    const f = this.feet[s];
    const over = this.mode === "free" ? 0 : clamp(-BACK - eu.x, 0, 0.9);
    f.heel += (over * f.w - f.heel) * (1 - exp(-dt * 30));
    if (f.heel > 0.01) {
      this.stretch(s ? "footR" : "footL", b.copy(this.X[I]).setY(this.X[I].y + sin(f.heel) * 0.13 * SCALE), true);
      this.hinge(L, S, I);
      read();
    }
    this.bend(S, I);
  }
  /** Keeps a foot within what its ankle allows. */
  private bend(S: number, I: number) {
    eu.setFromQuaternion(q2.copy(this.W[S]).invert().multiply(this.W[I]), "XYZ");
    if (abs(eu.x) > 1.9) eu.set(0.2, 0, 0);
    q2.setFromEuler(eu.set(clamp(eu.x, -BACK, 0.9), clamp(eu.y, -0.42, 0.42), clamp(eu.z, -0.38, 0.38), "XYZ"));
    this.W[I].multiplyQuaternions(this.W[S], q2);
  }
  /** Turns thigh and shin about their own length until the kneecap is where the knee points. */
  private hinge(L: number, S: number, I: number) {
    const A = this.X[L], K = this.X[S], F = this.X[I];
    b.subVectors(F, A);
    c.subVectors(K, A);
    c.addScaledVector(b, -c.dot(b) / max(0.001, b.lengthSq()));
    const bent = c.length();
    d.set(0, 0, 1).applyQuaternion(this.W[0]).multiplyScalar(0.2);
    if (bent > 0.001) d.addScaledVector(c, min(1, bent * 12) / bent);
    for (const [i, from, to] of [[L, A, K], [S, K, F]] as const) {
      const axis = b.subVectors(to, from).normalize();
      a.set(0, 0, 1).applyQuaternion(this.W[i]);
      a.addScaledVector(axis, -a.dot(axis));
      c.copy(d).addScaledVector(axis, -d.dot(axis));
      if (a.lengthSq() < 0.01 || c.lengthSq() < 0.001) continue;
      a.normalize(); c.normalize();
      const turn = Math.atan2(e.crossVectors(a, c).dot(axis), a.dot(c));
      this.W[i].premultiply(q1.setFromAxisAngle(axis, turn));
    }
  }
  private mode = "";
  private was = 0;
  private pace = 0;
  /** The sole, level with the ground but for `tip`: up on the toes, or back on the heel. */
  private sole(s: number, tip: number, toe = 0.08) {
    const root = this.rig.root;
    a.set(0, 0, 1).applyQuaternion(q1.copy(root.quaternion).multiply(TURN)).setY(0);
    const yaw = Math.atan2(a.x, a.z);
    q2.setFromEuler(eu.set(tip, yaw + (s ? -toe : toe), 0, "YXZ"));
    this.W[s ? at.footR : at.footL].slerp(q2, this.feet[s].w);
  }

  /* --- when they are not in charge ------------------------------------------------------------ */

  private physics(limp: number, dt: number) {
    const p = this.p, v = this.pv;
    JOINTS.forEach((n, i) => {
      this.aimWas[i].copy(this.aim[i]);
      this.aim[i].copy(this.X[at[n]]);
      // A head is a weight on top of the joint it turns on.
      if (n === "head") this.aim[i].add(a.set(0, 0.13 * SCALE, 0.02).applyQuaternion(this.W[at.head]));
    });
    if (limp <= 0) {
      if (this.limp) {
        // Back in charge: what physics left them with is where the next pose begins.
        this.limp = false;
        this.key = "!";
        for (const f of this.feet) { f.held = false; f.w = 0; }
      }
      JOINTS.forEach((_, i) => this.pWas[i].copy(this.aim[i]));
      return;
    }
    if (!this.limp) {
      this.limp = true;
      this.rods = RODS.map(([x, y]) => this.aim[J[x]].distanceTo(this.aim[J[y]]));
      JOINTS.forEach((_, i) => { p[i].copy(this.pWas[i]); v[i].add(a.subVectors(this.aim[i], this.pWas[i]).multiplyScalar(1 / dt).clampLength(0, 14)); this.aimWas[i].copy(this.aim[i]); });
    }
    // Muscles: a spring and a damper on every joint, weaker the limper they are.
    const grip = (1 - limp) * 260 + 14;
    const damp = (1 - limp) * 22 + 2.2;
    const n = 2;
    const h = dt / n;
    for (let r = 0; r < n; r += 1) {
      for (let i = 0; i < p.length; i += 1) {
        a.copy(this.aimWas[i]).lerp(this.aim[i], (r + 1) / n);
        b.subVectors(this.aim[i], this.aimWas[i]).multiplyScalar(1 / dt).clampLength(0, 30);
        // The hips are led along, so nobody slides out of the game.
        const g = i === 0 ? grip + 60 : grip;
        v[i].x += ((a.x - p[i].x) * g + (b.x - v[i].x) * damp) * h;
        v[i].z += ((a.z - p[i].z) * g + (b.z - v[i].z) * damp) * h;
        v[i].y += ((a.y - p[i].y) * grip + (b.y - v[i].y) * damp * 0.6 - 17 * limp) * h;
        this.pWas[i].copy(p[i]);
        p[i].addScaledVector(v[i], h);
      }
      for (let it = 0; it < 7; it += 1) {
        RODS.forEach(([x, y], i) => this.rod(J[x], J[y], this.rods[i], 1));
        for (const [x, y, l] of KEEP) if (p[J[x]].distanceTo(p[J[y]]) < l * SCALE) this.rod(J[x], J[y], l * SCALE, 0.6);
        this.knees();
        for (let i = 0; i < p.length; i += 1) p[i].y = max(p[i].y, GIRTH[i] * SCALE);
      }
      for (let i = 0; i < p.length; i += 1) {
        b.copy(v[i]);
        v[i].subVectors(p[i], this.pWas[i]).multiplyScalar(1 / h).clampLength(0, 26);
        if (p[i].y <= GIRTH[i] * SCALE + 0.004) {
          // A small bounce, and the ground takes the rest.
          v[i].y = max(v[i].y, b.y < -2.5 ? -b.y * 0.22 : 0);
          const rub = exp(-7 * h);
          v[i].x *= rub; v[i].z *= rub;
        }
      }
    }
    JOINTS.forEach((_, i) => this.pWas[i].copy(p[i]));
    this.wear();
  }
  private rod(i: number, j: number, len: number, k: number) {
    const P = this.p[i], Q = this.p[j];
    a.subVectors(Q, P);
    const l = a.length();
    if (l < 1e-5) return;
    a.multiplyScalar((((l - len) / l) * k) / 2);
    P.add(a);
    Q.sub(a);
  }
  /** A knee is a hinge that only goes one way: it stays in front of the line from hip to ankle. */
  private knees() {
    const p = this.p;
    // In front of them: across × up, off the pelvis.
    a.subVectors(p[J.legL], p[J.legR]);
    b.subVectors(p[J.chest], p[J.hips]);
    c.crossVectors(a, b).normalize();
    for (const [h, k, f] of KNEES) {
      a.addVectors(p[J[h]], p[J[f]]).multiplyScalar(0.5);
      const ahead = b.subVectors(p[J[k]], a).dot(c);
      if (ahead < 0.02) {
        p[J[k]].addScaledVector(c, (0.02 - ahead) * 0.6);
        p[J[f]].addScaledVector(c, (ahead - 0.02) * 0.4);
      }
    }
  }
  /** Turns the weights back into a person. */
  private wear() {
    const p = (n: Part) => this.p[J[n]];
    const old = (n: Part) => this.aim[J[n]];
    const trunk = (i: number, foot_: Part, top: Part, l: Part, r: Part) => {
      frame(m4, b.subVectors(old(top), old(foot_)), c.subVectors(old(l), old(r)));
      frame(m5, b.subVectors(p(top), p(foot_)), c.subVectors(p(l), p(r)));
      q1.setFromRotationMatrix(m5).multiply(q2.setFromRotationMatrix(m4).invert());
      this.W[i].premultiply(q1);
      return q1;
    };
    this.X[0].copy(p("hips"));
    trunk(at.hips, "hips", "chest", "legL", "legR");
    trunk(at.chest, "hips", "neck", "armL", "armR");
    this.W[at.spine].copy(this.W[at.hips]).slerp(this.W[at.chest], 0.5);
    for (const [bone, from, to] of LIMBS) this.turn(at[bone], a.subVectors(old(to), old(from)), b.subVectors(p(to), p(from)));
    for (const [end, up] of ENDS) this.W[at[end]].multiplyQuaternions(this.W[at[up]], this.loc[at[end]]);
    // Out cold or not, an ankle is an ankle.
    for (const [L, S, I] of [[at.legL, at.shinL, at.footL], [at.legR, at.shinR, at.footR]]) { this.hinge(L, S, I); this.bend(S, I); }
    // What the springs will start from when they get up.
    for (let i = 0; i < N; i += 1) {
      this.older[i].copy(this.last[i]);
      if (i === 0) this.last[0].copy(q1.copy(this.rig.root.quaternion).multiply(TURN).invert().multiply(this.W[0]));
      else this.last[i].copy(q1.copy(this.W[UP[i]]).invert().multiply(this.W[i]));
      this.off[i].set(0, 0, 0);
      this.offV[i].set(0, 0, 0);
    }
    this.hipLast.copy(this.X[0]).sub(this.rig.root.position).applyQuaternion(q1.copy(this.rig.root.quaternion).multiply(TURN).invert()).multiplyScalar(1 / SCALE);
  }
}
/** How far a shin leans over a flat foot before the heel has to come up. */
const BACK = 0.55;
const eu = new THREE.Euler();
const KNEES: [Part, Part, Part][] = [["legL", "shinL", "footL"], ["legR", "shinR", "footR"]];
const LIMBS: [Part, Part, Part][] = [["neck", "neck", "head"], ["head", "neck", "head"], ["armL", "armL", "foreL"], ["foreL", "foreL", "handL"], ["armR", "armR", "foreR"], ["foreR", "foreR", "handR"], ["legL", "legL", "shinL"], ["shinL", "shinL", "footL"], ["legR", "legR", "shinR"], ["shinR", "shinR", "footR"]];
const ENDS: [Part, Part][] = [["handL", "foreL"], ["handR", "foreR"], ["footL", "shinL"], ["footR", "shinR"], ["hair", "head"]];
const fa = new V(), fb = new V(), fc = new V();
function frame(m: THREE.Matrix4, up: Vec, across: Vec) {
  fa.copy(up).normalize();
  fb.copy(across).addScaledVector(fa, -across.dot(fa)).normalize();
  fc.crossVectors(fb, fa);
  m.makeBasis(fb, fa, fc);
}

const bodies = new WeakMap<Rig, Body>();
export function bodyOf(rig: Rig): Body {
  let x = bodies.get(rig);
  if (!x) { x = new Body(rig); bodies.set(rig, x); }
  return x;
}
export const forgetBody = (rig: Rig) => bodies.delete(rig);

/** The same height and the same flight, spent differently: quick off the ground, slow over the top. */
export function hang(y: number, vy: number, gravity: number) {
  if (y <= 0) return y;
  const top = y + (vy * vy) / (2 * gravity);
  return top * (1 - Math.pow(max(0, 1 - y / top), 1.32));
}
/** Where they are in the air: 1 going up, 0 at the top, -1 coming down. */
export const arc = (y: number, vy: number, gravity: number) => (y <= 0 ? 0 : clamp(vy / Math.sqrt(2 * gravity * (y + (vy * vy) / (2 * gravity))), -1, 1));
