import * as THREE from "three";
import { Builder, bend, canvasTexture, inkMaterial, softDot, toonMaterial } from "./gfx";

/** What a runner is doing, as one number that fits in a message. */
export const F = {
  slide: 1,
  drink: 2,
  crash: 4,
  boost: 8,
  shield: 16,
  carpet: 32,
  high: 64,
  smoke: 128,
  pet: 256,
  slow: 512,
  flip: 1024,
  blink: 2048,
  cooked: 4096,
  win: 8192,
} as const;

type Look = { skin: number; hair: number; pants: number; shoe: number; extra: "chef" | "fez" | "simit" | "tourist" | "fan" };

/** One character per lane. The shirt is always the player's own colour. */
const LOOKS: Look[] = [
  { skin: 0xc98a5c, hair: 0x2a1a14, pants: 0x3b4a78, shoe: 0xffffff, extra: "simit" },
  { skin: 0xe0ac7e, hair: 0x3a2216, pants: 0x4a2f52, shoe: 0xffd23d, extra: "fez" },
  { skin: 0xd79c6c, hair: 0x1c1412, pants: 0xf4f0e6, shoe: 0xe8302a, extra: "chef" },
  { skin: 0xf0c49c, hair: 0xb5601f, pants: 0xb79a6a, shoe: 0x2f8fd0, extra: "tourist" },
  { skin: 0x9c6640, hair: 0x140e10, pants: 0x25304a, shoe: 0xa6ff4d, extra: "fan" },
];

let toon: THREE.MeshToonMaterial;
let ink: THREE.MeshBasicMaterial;

function part(fn: (b: Builder) => void): THREE.Group {
  const b = new Builder();
  fn(b);
  const geo = b.build();
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, toon);
  m.castShadow = true;
  g.add(m, new THREE.Mesh(geo, ink));
  return g;
}

function limb(upper: (b: Builder) => void, lower: (b: Builder) => void, len: number) {
  const top = part(upper);
  const joint = part(lower);
  joint.position.y = -len;
  top.add(joint);
  return { top, joint };
}

export class Runner {
  root = new THREE.Group();
  private body = new THREE.Group();
  private head: THREE.Group;
  private arms: ReturnType<typeof limb>[];
  private legs: ReturnType<typeof limb>[];
  private beer: THREE.Group;
  private joint: THREE.Group;
  private carpet: THREE.Group;
  private bubble: THREE.Mesh;
  private blob: THREE.Mesh;
  private stars: THREE.Group;
  private cat: THREE.Group;
  private scarf: THREE.Group | null = null;
  tag: THREE.Mesh | null = null;
  private phase = Math.random() * 6;
  private squash = 1;
  private spin = 0;

  constructor(lane: number, color: string, name: string | null) {
    toon ??= toonMaterial();
    ink ??= inkMaterial();
    const L = LOOKS[lane];
    const shirt = new THREE.Color(color).getHex();
    const dark = new THREE.Color(color).multiplyScalar(0.62).getHex();

    const torso = part((b) => {
      b.pill(0.235, 0.26, shirt, [0, 0.93, 0], { s: [1.08, 1, 0.86] });
      b.cyl(0.235, 0.22, 0.14, L.pants, [0, 0.67, 0], { s: [1.05, 1, 0.88] });
      b.cyl(0.25, 0.25, 0.05, 0x2a1a14, [0, 0.745, 0], { s: [1.03, 1, 0.88] });
      b.cyl(0.09, 0.1, 0.12, L.skin, [0, 1.23, 0]);
      if (L.extra === "chef") {
        b.box(0.3, 0.42, 0.04, 0xffffff, [0, 0.88, -0.205]);
        b.box(0.13, 0.06, 0.06, 0xffffff, [-0.09, 0.77, 0.23], { r: [0, 0, 0.6] });
        b.box(0.13, 0.06, 0.06, 0xffffff, [0.09, 0.77, 0.23], { r: [0, 0, -0.6] });
        b.cyl(0.025, 0.025, 0.62, 0xc9ced6, [0, 1.02, 0.25], { r: [0, 0, 0.7], seg: 6 });
        b.ball(0.095, 0xc9ced6, [0.22, 1.27, 0.25]);
      }
      if (L.extra === "fez") {
        b.box(0.2, 0.46, 0.06, 0x7a1024, [-0.15, 0.95, 0.19]);
        b.box(0.2, 0.46, 0.06, 0x7a1024, [0.15, 0.95, 0.19]);
        for (let i = 0; i < 4; i += 1) b.bead(0.028, 0xffd23d, [0, 0.8 + i * 0.1, 0.23]);
      }
      if (L.extra === "tourist") {
        b.box(0.4, 0.46, 0.2, 0xff7a1a, [0, 0.98, 0.28]);
        b.box(0.3, 0.2, 0.08, 0xd85a0a, [0, 0.88, 0.41]);
        b.cyl(0.08, 0.08, 0.44, 0x2f8fd0, [0, 1.27, 0.28], { r: [0, 0, Math.PI / 2] });
      }
      if (L.extra === "fan") {
        b.box(0.16, 0.05, 0.03, 0xffffff, [0, 1.09, 0.215]);
        b.box(0.05, 0.24, 0.03, 0xffffff, [0.05, 0.97, 0.22], { r: [0, 0, -0.25] });
      }
      if (L.extra === "simit") b.box(0.34, 0.36, 0.05, 0xfff3d6, [0, 0.9, -0.2]);
    });
    this.body.add(torso);

    this.head = part((b) => {
      b.ball(0.27, L.skin, [0, 0.22, 0], { seg: 18, s: [1, 1.02, 0.96], shade: 0.9 });
      for (const x of [-1, 1]) {
        b.ball(0.06, L.skin, [x * 0.27, 0.2, 0]);
        b.ball(0.068, 0xffffff, [x * 0.1, 0.25, -0.215], { s: [0.85, 1.15, 0.5], shade: 1 });
        b.ball(0.034, 0x12051f, [x * 0.095, 0.25, -0.25], { s: [1, 1.2, 0.5] });
        b.box(0.11, 0.03, 0.04, L.hair, [x * 0.1, 0.35, -0.235], { r: [0, 0, x * -0.2] });
      }
      b.ball(0.05, L.skin, [0, 0.18, -0.275]);
      b.pill(0.03, 0.12, L.hair, [0, 0.115, -0.25], { r: [0, 0, Math.PI / 2] });
      b.add(new THREE.SphereGeometry(0.287, 16, 9, 0, Math.PI * 2, 0, 1.75), L.hair, [0, 0.235, 0.035], { r: [0.42, 0, 0], shade: 0.7 });
      if (L.extra === "chef") {
        b.cyl(0.22, 0.24, 0.16, 0xffffff, [0, 0.52, 0]);
        for (let i = 0; i < 6; i += 1) b.ball(0.135, 0xffffff, [Math.cos(i * 1.047) * 0.14, 0.68, Math.sin(i * 1.047) * 0.14], { shade: 0.88 });
        b.ball(0.16, 0xffffff, [0, 0.74, 0], { shade: 0.9 });
        b.cyl(0.243, 0.245, 0.05, shirt, [0, 0.465, 0]);
      }
      if (L.extra === "fez") {
        b.cyl(0.15, 0.2, 0.27, 0xd01f2e, [0, 0.57, 0]);
        b.cyl(0.01, 0.01, 0.16, 0x12051f, [0.08, 0.7, 0.04], { r: [0, 0, 1.2], seg: 5 });
        b.pill(0.03, 0.14, 0x12051f, [0.18, 0.61, 0.06]);
      }
      if (L.extra === "simit") {
        // The tray he has never once dropped.
        b.ring(0.13, 0.05, 0xffffff, [0, 0.5, 0], { r: [Math.PI / 2, 0, 0] });
        b.cyl(0.46, 0.42, 0.06, 0xb87333, [0, 0.58, 0], { seg: 20 });
        for (let l = 0; l < 3; l += 1) for (let i = 0; i < 6 - l; i += 1) {
          const a = (i / (6 - l)) * 6.283 + l * 0.5;
          b.ring(0.105, 0.04, l % 2 ? 0xc97b2f : 0xa9581c, [Math.cos(a) * (0.3 - l * 0.07), 0.65 + l * 0.085, Math.sin(a) * (0.3 - l * 0.07)], { r: [Math.PI / 2, 0, 0], seg: 10 });
        }
      }
      if (L.extra === "tourist") {
        b.cyl(0.42, 0.42, 0.035, 0xf5deA0, [0, 0.41, 0], { seg: 20 });
        b.cyl(0.2, 0.26, 0.2, 0xf5dea0, [0, 0.51, 0]);
        b.cyl(0.262, 0.268, 0.06, shirt, [0, 0.45, 0]);
      }
      if (L.extra === "fan") {
        b.cyl(0.285, 0.29, 0.07, 0xffffff, [0, 0.36, 0], { r: [0.12, 0, 0], seg: 16 });
        b.box(0.12, 0.05, 0.05, 0xffffff, [0.05, 0.37, 0.3], { r: [0, 0, 0.4] });
        for (let i = 0; i < 5; i += 1) b.add(new THREE.ConeGeometry(0.075, 0.2, 5), shirt, [0, 0.55 - Math.abs(i - 1.5) * 0.02, -0.16 + i * 0.09], { r: [i * 0.22 - 0.35, 0, 0] });
      }
    });
    this.head.position.y = 1.25;
    this.body.add(this.head);

    this.arms = [-1, 1].map((s) => {
      const a = limb(
        (b) => b.ball(0.1, shirt, [0, 0, 0]).pill(0.08, 0.14, shirt, [0, -0.1, 0]),
        (b) => b.pill(0.066, 0.15, L.skin, [0, -0.09, 0]).ball(0.09, L.skin, [0, -0.24, 0]).cyl(0.075, 0.075, 0.045, dark, [0, -0.02, 0]),
        0.21,
      );
      a.top.position.set(s * 0.29, 1.12, 0);
      return a;
    });
    this.legs = [-1, 1].map((s) => {
      const l = limb(
        (b) => b.pill(0.1, 0.2, L.pants, [0, -0.13, 0]),
        (b) => b.pill(0.082, 0.17, L.pants, [0, -0.11, 0]).box(0.16, 0.12, 0.32, L.shoe, [0, -0.27, -0.06]).box(0.17, 0.045, 0.34, 0xffffff, [0, -0.325, -0.06]).cyl(0.085, 0.085, 0.05, 0xffffff, [0, -0.2, 0]),
        0.27,
      );
      l.top.position.set(s * 0.12, 0.65, 0);
      return l;
    });
    for (const x of [...this.arms, ...this.legs]) this.body.add(x.top);

    if (L.extra === "fan") {
      this.scarf = part((b) => {
        for (let i = 0; i < 6; i += 1) b.box(0.2, 0.05, 0.15, i % 2 ? 0xffffff : shirt, [0, 0, 0.08 + i * 0.15]);
      });
      this.scarf.position.set(0.05, 1.22, 0.16);
      const wrap = part((b) => b.ring(0.15, 0.065, shirt, [0, 1.24, 0], { r: [Math.PI / 2, 0, 0] }));
      this.body.add(this.scarf, wrap);
    }

    this.beer = part((b) => {
      b.cyl(0.11, 0.1, 0.26, 0xffb31a, [0, 0, 0], { glow: 0.5 }).cyl(0.12, 0.115, 0.07, 0xffffff, [0, 0.16, 0], { glow: 0.3 });
      b.ball(0.07, 0xffffff, [0.06, 0.21, 0], { glow: 0.3 }).ring(0.08, 0.022, 0xdcecf5, [0, 0, 0.13], { r: [0, Math.PI / 2, 0] });
    });
    this.beer.position.set(0, -0.28, -0.12);
    this.arms[1].joint.add(this.beer);
    this.joint = part((b) => b.cyl(0.022, 0.03, 0.24, 0xfff8ec, [0, 0, -0.1], { r: [-Math.PI / 2, 0, 0], seg: 6 }).bead(0.036, 0xff5a1f, [0, 0, -0.23], { glow: 3 }));
    this.joint.position.set(0, 0.11, -0.28);
    this.head.add(this.joint);
    this.cat = part((b) => {
      b.ball(0.2, 0xff9d3b, [0, 0.2, 0], { s: [0.9, 1.15, 1] }).ball(0.17, 0xff9d3b, [0, 0.52, 0.05]);
      for (const e of [-1, 1]) b.add(new THREE.ConeGeometry(0.06, 0.13, 4), 0xff9d3b, [e * 0.1, 0.68, 0.04]).bead(0.032, 0xb9f77a, [e * 0.065, 0.55, 0.2], { glow: 1 });
      b.pill(0.04, 0.3, 0xff9d3b, [0.2, 0.2, -0.1], { r: [0.4, 0, -0.5] });
    });
    this.cat.position.set(0.32, 0, -0.55);
    this.root.add(this.cat);

    this.carpet = part((b) => {
      for (let i = 0; i < 10; i += 1) {
        const z = -0.9 + i * 0.2;
        const y = Math.sin(i * 0.9) * 0.05 + (i > 8 || i < 1 ? 0.06 : 0);
        b.box(1.15, 0.05, 0.21, 0xb81838, [0, y, z]).box(0.95, 0.055, 0.21, i % 9 ? 0xffc93d : 0xb81838, [0, y + 0.003, z]).box(0.8, 0.06, 0.21, i % 3 ? 0x1a57a8 : 0xfff0cf, [0, y + 0.006, z]);
      }
      for (let i = 0; i < 7; i += 1) for (const z of [-1.05, 1.05]) b.box(0.04, 0.03, 0.14, 0xfff0cf, [-0.48 + i * 0.16, 0.03, z]);
    });
    this.root.add(this.carpet);

    this.bubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 24, 16),
      bend(new THREE.MeshLambertMaterial({ color: 0x2f7dff, emissive: 0x3f8cff, transparent: true, opacity: 0.9, depthWrite: false }), "bubble", (s) => {
        s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "diffuseColor.a = 0.06 + pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.2) * 0.85;\n#include <opaque_fragment>");
      }),
    );
    this.bubble.position.y = 0.95;
    this.root.add(this.bubble);

    this.stars = part((b) => {
      for (let i = 0; i < 4; i += 1) b.add(new THREE.OctahedronGeometry(0.09), [0xffe14d, 0xff3d9a, 0x2de2e6, 0xa6ff4d][i], [Math.cos(i * 1.57) * 0.42, 0, Math.sin(i * 1.57) * 0.42], { glow: 1.5 });
    });
    this.stars.position.y = 2.1;
    this.root.add(this.stars);

    this.blob = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      bend(new THREE.MeshBasicMaterial({ map: softDot(), color: 0x0a0414, transparent: true, opacity: 0.6, depthWrite: false }), "blob"),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.root.add(this.body, this.blob);

    if (name) {
      const tex = canvasTexture(256, 80, (c) => {
        c.font = "900 38px Rubik, system-ui, sans-serif";
        const w = Math.min(230, c.measureText(name).width + 36);
        c.fillStyle = color;
        c.strokeStyle = "#12051f";
        c.lineWidth = 6;
        c.beginPath();
        c.roundRect(128 - w / 2, 8, w, 52, 24);
        c.fill();
        c.stroke();
        c.beginPath();
        c.moveTo(116, 60);
        c.lineTo(140, 60);
        c.lineTo(128, 76);
        c.fill();
        c.fillStyle = "#12051f";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(name, 128, 36, 214);
      });
      this.tag = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.6), bend(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, fog: false }), "tag"));
      this.tag.position.y = 2.75;
      this.tag.renderOrder = 20;
      this.root.add(this.tag);
    }
  }

  /** Poses the runner. `speed` drives the legs; `flags` is what is happening to them. */
  pose(dt: number, time: number, x: number, y: number, dist: number, speed: number, lean: number, flags: number) {
    const on = (f: number) => (flags & f) !== 0;
    const { body, head, arms, legs } = this;
    this.root.position.set(x, y, -dist);
    this.blob.position.y = 0.05 - y;
    const drinking = on(F.drink);
    const petting = on(F.pet);
    const cooked = on(F.cooked);
    const riding = on(F.carpet);
    this.phase += dt * (2.5 + speed * 0.72);
    const p = this.phase;
    const air = y > 0.06 && !riding;
    const go = Math.min(1, speed / 9);

    this.squash += ((cooked ? 0.07 : 1) - this.squash) * Math.min(1, dt * 16);
    body.scale.set(1 + (1 - this.squash) * 0.7, this.squash, 1 + (1 - this.squash) * 0.7);
    this.spin = on(F.crash) ? this.spin + dt * 13 : this.spin * Math.max(0, 1 - dt * 12);
    body.rotation.set(-0.14 * go, on(F.crash) ? Math.sin(this.spin) * 0.7 : 0, lean);
    body.position.y = Math.abs(Math.sin(p)) * 0.085 * go;
    head.rotation.set(0.1 * go, 0, Math.sin(p) * 0.05);

    legs.forEach((l, i) => {
      const s = Math.sin(p + i * Math.PI);
      l.top.rotation.set(s * 1.05 * go, 0, 0);
      l.joint.rotation.x = -(0.25 + Math.max(0, Math.cos(p + i * Math.PI)) * 1.5) * go;
    });
    arms.forEach((a, i) => {
      const s = Math.sin(p + (1 - i) * Math.PI);
      a.top.rotation.set(s * 1.0 * go, 0, (i ? 1 : -1) * 0.18);
      a.joint.rotation.set(0.35 + 1.1 * go, 0, 0);
    });

    if (air) {
      legs[0].top.rotation.x = 0.9;
      legs[0].joint.rotation.x = -1.3;
      legs[1].top.rotation.x = -0.5;
      legs[1].joint.rotation.x = -0.6;
      arms.forEach((a, i) => a.top.rotation.set(0.6, 0, (i ? 1 : -1) * 1.9));
    }
    if (on(F.slide)) {
      body.rotation.x = 1.18;
      body.position.y = -0.38;
      body.position.z = 0.5;
      legs[0].top.rotation.x = 0.2;
      legs[1].top.rotation.x = -0.1;
      legs[0].joint.rotation.x = legs[1].joint.rotation.x = -0.1;
      arms.forEach((a, i) => a.top.rotation.set(-0.5, 0, (i ? 1 : -1) * 1.0));
      head.rotation.x = -0.6;
    } else body.position.z = 0;
    if (riding) {
      body.position.y = 0.05;
      body.rotation.set(-0.12, 0, lean * 1.4 + Math.sin(time * 3) * 0.06);
      legs.forEach((l, i) => {
        l.top.rotation.set(i ? 0.5 : -0.25, 0, (i ? 1 : -1) * 0.22);
        l.joint.rotation.x = -0.35;
      });
      arms.forEach((a, i) => a.top.rotation.set(0, 0, (i ? 1 : -1) * (1.35 + Math.sin(time * 5) * 0.12)));
    }
    if (drinking) {
      const gulp = Math.sin(time * 9) * 0.1;
      arms[1].top.rotation.set(1.5 + gulp, 0, -0.32);
      arms[1].joint.rotation.x = 1.35;
      arms[0].top.rotation.set(0, 0, -0.75);
      head.rotation.x = 0.42 + gulp;
      body.rotation.x = 0.1;
    }
    if (petting) {
      body.rotation.x = -0.75;
      body.position.y = -0.1;
      legs.forEach((l) => l.joint.rotation.set(-0.5, 0, 0));
      arms[1].top.rotation.set(1.25 + Math.sin(time * 11) * 0.22, 0, 0.1);
      arms[1].joint.rotation.x = 0.2;
    }
    if (on(F.smoke)) {
      arms[0].top.rotation.set(1.6, 0, 0.35);
      arms[0].joint.rotation.x = 1.5;
      head.rotation.x = 0.25;
    }
    if (on(F.high)) {
      head.rotation.z = Math.sin(time * 2.6) * 0.35;
      body.rotation.z += Math.sin(time * 2.1) * 0.16;
    }
    if (on(F.win)) {
      body.position.y = Math.abs(Math.sin(time * 6)) * 0.55;
      body.rotation.set(0, Math.PI + Math.sin(time * 3) * 0.6, 0);
      arms.forEach((a, i) => {
        a.top.rotation.set(0, 0, (i ? 1 : -1) * (2.7 + Math.sin(time * 12) * 0.25));
        a.joint.rotation.x = 0.2;
      });
      legs.forEach((l, i) => l.top.rotation.set(Math.sin(time * 6 + i * Math.PI) * 0.7, 0, 0));
    }

    if (this.scarf) this.scarf.rotation.set(-0.15 - 0.3 * (1 - go) * 3 + Math.sin(time * 14) * 0.16 * go, Math.sin(time * 9) * 0.25, 0);
    this.beer.visible = drinking;
    this.joint.visible = on(F.smoke) || on(F.high);
    this.cat.visible = petting;
    this.carpet.visible = riding;
    this.carpet.position.y = 0.02 + Math.sin(time * 6) * 0.05;
    this.carpet.rotation.z = lean * 1.2;
    this.bubble.visible = on(F.shield) && !cooked;
    this.bubble.scale.setScalar(1 + Math.sin(time * 5) * 0.03);
    this.stars.visible = (on(F.high) || on(F.flip) || on(F.crash)) && !cooked;
    this.stars.rotation.y = time * 5;
    this.body.visible = !on(F.blink) || Math.sin(time * 38) > -0.35;
  }

  faceTag(camera: THREE.Camera) {
    if (!this.tag) return;
    this.tag.quaternion.copy(camera.quaternion);
    const d = Math.hypot(camera.position.z - this.root.position.z, camera.position.x - this.root.position.x);
    this.tag.scale.setScalar(Math.min(4.5, Math.max(0.8, d / 14)));
    this.tag.position.y = 2.6 + this.tag.scale.y * 0.25;
  }
}

/** The shared materials belong to one WebGL context; drop them with it. */
export function resetRunnerMaterials() {
  toon = undefined as unknown as THREE.MeshToonMaterial;
  ink = undefined as unknown as THREE.MeshBasicMaterial;
}
