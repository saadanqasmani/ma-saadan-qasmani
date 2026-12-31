import * as THREE from "three";
import { SCALE } from "@/lib/play/race/cast";
import { Cat } from "../fight/lulu";
import { makePaint, Shape } from "./models";
import type { Rig } from "./people";

/*
 * What goes with an emote: the phone, the camera, the coin, the cat. The
 * bodies are moved by PICKS in people.ts; this only follows their hands.
 */

const { sin, max, min, PI } = Math;
const step = (a: number, b: number, t: number) => { const v = max(0, min(1, (t - a) / (b - a))); return v * v * (3 - 2 * v); };

/** Lulu's place, a little to her left, in Lilichka's own metres. */
export const LULU: [number, number, number] = [0.46, 0, 0.32];
/** When the coin leaves the thumb, and when it is back. */
export const COIN = [0.95, 2.05] as const;

export class Emotes {
  private group = new THREE.Group();
  private paint = makePaint();
  private things: Record<string, THREE.Mesh> = {};
  private cat: Cat | null = null;
  private flash = new THREE.PointLight(0xffffff, 0, 6);
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  private from = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.group.add(this.flash);
    this.make("phone", new Shape().box(0.085, 0.175, 0.012, 0, 0, 0, 0x14141a, { r: 0.012 }).box(0.074, 0.16, 0.003, 0, 0, 0.0065, 0x9fd4ff, { r: 0, glow: 0.5 }).box(0.03, 0.03, 0.006, 0.02, 0.06, -0.008, 0x2a2a32, { r: 0.006 }));
    this.make("camera", new Shape().cyl(0.021, 0.021, 0.13, 0, -0.01, 0, 0x26262e).box(0.15, 0.1, 0.07, 0, 0.115, 0, 0x17171c, { r: 0.014 }).cyl(0.036, 0.038, 0.06, 0, 0.115, 0.06, 0x26262e, { rx: PI / 2 }).cyl(0.028, 0.028, 0.006, 0, 0.115, 0.092, 0x4ab8ff, { rx: PI / 2, glow: 0.4 }).ball(0.011, 0.05, 0.15, 0.036, 0xff2347, { glow: 3 }));
    this.make("coin", new Shape().cyl(0.042, 0.042, 0.007, 0, 0, 0, 0xffc94a, { glow: 0.12, seg: 28 }).cyl(0.032, 0.032, 0.009, 0, 0, 0, 0xffe08a, { glow: 0.12, seg: 28 }));
    // Everything that was on it has been eaten, and it has not been washed since.
    this.make("plate", new Shape().lathe([[0.001, -0.012], [0.075, -0.012], [0.1, -0.006], [0.128, 0.012], [0.124, 0.017], [0.096, 0.001], [0.001, -0.004]], 0, 0, 0, 0xf4eee0, { seg: 32 }).ball(0.05, 0.02, -0.001, 0.01, 0x9a5a1c, { sy: 0.1, sx: 1.2 }).ball(0.026, -0.045, -0.001, -0.03, 0xc77a22, { sy: 0.14 }).cap(0.004, 0.014, -0.02, 0.004, 0.045, 0xfff6dc, { rz: 1.4 }));
  }
  private make(n: string, s: Shape) {
    const m = new THREE.Mesh(s.done(), this.paint);
    m.visible = false;
    m.frustumCulled = false;
    this.things[n] = m;
    this.group.add(m);
  }

  /** Straight after the body has moved. `t` counts from the moment they were chosen. */
  tick(rig: Rig, t: number, long: number) {
    for (const m of Object.values(this.things)) m.visible = false;
    if (this.cat) this.cat.root.visible = false;
    this.flash.intensity = 0;
    if (!rig.bones) return;
    const turn = rig.root.rotation.y;
    if (rig.look.id === "lilichka") this.lulu(rig, t);
    if (t > long) return;
    if (rig.look.id === "pleeboo" || rig.look.id === "jakho") {
      const m = this.things[rig.look.id === "jakho" ? "phone" : "camera"];
      m.visible = t > 0.18 && t < long - 0.25;
      this.palm(rig, m.position);
      const face = rig.bones.head.getWorldPosition(this.v);
      face.y += 0.08;
      m.lookAt(face);
      m.scale.setScalar(SCALE);
      if (rig.look.id === "jakho") {
        // Held at the bottom edge, so there is something to see.
        m.position.y += 0.07;
        const f = max(1 - Math.abs(t - 2.25) / 0.09, 1 - Math.abs(t - 4) / 0.09, 0);
        this.flash.position.copy(m.position).addScaledVector(this.w.subVectors(face, m.position).normalize(), 0.15);
        this.flash.intensity = f * 14;
      }
    }
    if (rig.look.id === "basim") {
      const m = this.things.plate, tip = step(2.2, 2.6, t) * (1 - step(3.8, 4.2, t));
      m.visible = t > 0.25 && t < long - 0.4;
      m.scale.setScalar(SCALE);
      this.palm(rig, m.position);
      // Tilted, so you can see for yourself.
      m.rotation.set(-0.25 - tip * 0.75, turn, 0, "YXZ");
      m.position.y += 0.045 + tip * 0.05;
    }
    if (rig.look.id === "saddy") {
      const m = this.things.coin;
      m.visible = t > 0.25 && t < 3.2;
      m.scale.setScalar(SCALE);
      this.palm(rig, this.v);
      this.v.y += 0.035;
      const k = (t - COIN[0]) / (COIN[1] - COIN[0]);
      if (k <= 0) this.from.copy(this.v);
      m.position.copy(this.v);
      m.rotation.set(0.15, 0, 0);
      if (k > 0 && k < 1) {
        m.position.lerpVectors(this.from, this.v, k);
        m.position.y += 4 * k * (1 - k) * 0.95;
        m.rotation.set(k * PI * 14 + 0.15, turn, 0);
      }
    }
  }

  private lulu(rig: Rig, t: number) {
    const c = (this.cat ??= this.fetch());
    const go = step(1.3, 2.75, t);
    c.root.visible = t > 1.3;
    if (!c.root.visible) return;
    const k = 1 - go;
    // In from the side at a trot, round in front of her, and down she sits.
    this.v.set(LULU[0] + k * 1.7, 0, LULU[2] - sin(k * PI) * 0.12);
    this.place(rig, this.v);
    c.root.position.copy(this.v);
    c.root.scale.setScalar(0.78);
    const sit = step(2.65, 3.05, t);
    // Nose along +x: first towards her, then round to the front.
    c.root.rotation.y = rig.root.rotation.y + sit * 1.15;
    const pet = step(3.4, 3.8, t) * (1 - step(6.7, 7.1, t));
    c.pose(t, { run: min(1, k * 5) * 0.75, ph: t * 13, sit, nod: 0.35 + pet * (0.12 + sin(t * 5) * 0.09), look: sit * 0.3 + pet * sin(t * 2.5) * 0.12, open: t > 2.9 && t < 3.2 });
  }
  private fetch() {
    const c = new Cat(this.paint);
    this.group.add(c.root);
    return c;
  }

  /** From somebody's own metres to the world. */
  private place(rig: Rig, v: THREE.Vector3) {
    return v.set(-v.x, v.y, -v.z).multiplyScalar(SCALE).applyQuaternion(rig.root.quaternion).add(rig.root.position);
  }
  private palm(rig: Rig, out: THREE.Vector3) {
    const h = rig.bones!.handR;
    const [x, y, z] = (rig.bones!.handL.userData.palm as number[] | undefined) ?? [0, -0.1, 0.018];
    h.updateWorldMatrix(true, false);
    return h.localToWorld(out.set(-x, y, z));
  }

  dispose() {
    this.group.removeFromParent();
    Object.values(this.things).forEach((m) => m.geometry.dispose());
    this.cat?.dispose();
    this.paint.dispose();
  }
}
