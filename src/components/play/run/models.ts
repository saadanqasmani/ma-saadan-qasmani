import * as THREE from "three";
import type { ObstacleKind } from "@/lib/play/run";
import { Builder, canvasTexture, softDot, bend, worldMaterial } from "./gfx";

/*
 * Everything solid on the street, built out of boxes and balls.
 * Obstacles have their front edge at z = 0 and run back towards -z.
 */

const INK = 0x1d1420;

function wheels(b: Builder, xs: number, zs: number[], r = 0.33) {
  for (const z of zs) for (const x of [-xs, xs]) {
    b.cyl(r, r, 0.2, INK, [x, r, z], { r: [0, 0, Math.PI / 2] });
    b.cyl(r * 0.5, r * 0.5, 0.22, 0xc9ced6, [x, r, z], { r: [0, 0, Math.PI / 2], seg: 8 });
  }
}

const MAKE: Record<ObstacleKind, (b: Builder) => void> = {
  fish(b) {
    // Crates of the morning's catch on ice.
    for (const [x, y, z, c] of [[-0.3, 0, -0.3, 0x2f7fb8], [0.33, 0, -0.3, 0xe8edf0], [-0.3, 0, -0.82, 0xe8edf0], [0.33, 0, -0.82, 0x2f7fb8], [0, 0.34, -0.5, 0xd8543a]] as const) {
      b.box(0.6, 0.3, 0.48, c, [x, y + 0.16, z]);
      b.box(0.52, 0.06, 0.4, 0xeefaff, [x, y + 0.32, z]);
      for (let i = 0; i < 3; i += 1) {
        b.ball(0.075, i % 2 ? 0x8fb2c4 : 0xf0957a, [x - 0.15 + i * 0.15, y + 0.39, z], { s: [0.7, 0.6, 2.2], seg: 8 });
        b.add(new THREE.ConeGeometry(0.07, 0.1, 4), 0x6d93a8, [x - 0.15 + i * 0.15, y + 0.39, z + 0.19], { r: [-Math.PI / 2, 0, 0] });
      }
    }
  },
  melons(b) {
    b.box(1.3, 0.3, 0.95, 0x9a6233, [0, 0.16, -0.5]);
    for (let i = 0; i < 3; i += 1) b.box(1.34, 0.05, 0.99, 0xc98a4c, [0, 0.07 + i * 0.11, -0.5]);
    for (const [x, y, z] of [[-0.4, 0.45, -0.3], [0.02, 0.45, -0.28], [0.42, 0.45, -0.3], [-0.38, 0.45, -0.75], [0.05, 0.45, -0.75], [0.44, 0.45, -0.72], [-0.18, 0.72, -0.5]]) {
      b.ball(0.23, 0x2f8a3a, [x, y, z]);
      b.ring(0.225, 0.022, 0x123f1c, [x, y, z], { seg: 12 });
      b.ring(0.225, 0.022, 0x123f1c, [x, y, z], { r: [0, Math.PI / 2, 0], seg: 12 });
    }
    b.cyl(0.24, 0.24, 0.1, 0x2f8a3a, [0.24, 0.72, -0.42], { r: [Math.PI / 2, 0, 0], seg: 16 });
    b.cyl(0.21, 0.21, 0.11, 0xff4458, [0.24, 0.72, -0.41], { r: [Math.PI / 2, 0, 0], seg: 16 });
  },
  spices(b) {
    [[-0.42, 0xe2331f], [0, 0xf5b81f], [0.42, 0x6f9c2c]].forEach(([x, c], i) => {
      for (const z of [-0.25, -0.72]) {
        b.cyl(0.24, 0.2, 0.46, 0xd9b98a, [x, 0.23, z]);
        b.ring(0.23, 0.05, 0xf0d9ae, [x, 0.46, z], { r: [Math.PI / 2, 0, 0] });
        b.add(new THREE.ConeGeometry(0.21, 0.36, 12), z < -0.5 ? [0xb8411f, 0x8f3f97, 0xf0e2c0][i] : c, [x, 0.64, z], { shade: 0.65 });
      }
    });
  },
  barrier(b) {
    for (const x of [-0.52, 0.52]) {
      b.box(0.09, 0.95, 0.09, 0xe8e8e8, [x, 0.46, -0.1], { r: [0.2, 0, 0] });
      b.box(0.09, 0.95, 0.09, 0xe8e8e8, [x, 0.46, -0.36], { r: [-0.2, 0, 0] });
      b.ball(0.09, 0xffb020, [x, 0.98, -0.24], { glow: 2.2 });
    }
    for (const y of [0.42, 0.76]) for (let i = 0; i < 6; i += 1) b.box(0.225, 0.2, 0.06, i % 2 ? 0xffffff : 0xe8302a, [-0.56 + i * 0.225, y, -0.08]);
  },
  tea(b) {
    b.cyl(0.4, 0.4, 0.05, 0xe0a83e, [0, 0.56, -0.55], { seg: 18 });
    b.ring(0.4, 0.025, 0xffd675, [0, 0.585, -0.55], { r: [Math.PI / 2, 0, 0], seg: 18 });
    for (let i = 0; i < 3; i += 1) b.cyl(0.03, 0.03, 0.58, 0x7a4524, [Math.sin(i * 2.1) * 0.2, 0.28, -0.55 + Math.cos(i * 2.1) * 0.2], { r: [Math.cos(i * 2.1) * -0.25, 0, Math.sin(i * 2.1) * 0.25], seg: 6 });
    for (const [x, z] of [[-0.16, -0.45], [0.18, -0.5], [0, -0.72]]) {
      b.cyl(0.1, 0.1, 0.015, 0xffffff, [x, 0.595, z], { seg: 10 });
      b.cyl(0.055, 0.04, 0.13, 0xc4321a, [x, 0.665, z], { seg: 8, glow: 0.4 });
    }
    b.cyl(0.09, 0.13, 0.2, 0xc7ccd4, [0.02, 0.69, -0.58]);
    for (const [x, z, c] of [[-0.55, -0.35, 0xd42045], [0.55, -0.35, 0x1f7fc4], [-0.5, -0.9, 0x1f7fc4], [0.52, -0.85, 0xd42045]] as const) {
      b.box(0.34, 0.09, 0.34, c, [x, 0.36, z]);
      for (const dx of [-0.13, 0.13]) for (const dz of [-0.13, 0.13]) b.box(0.045, 0.33, 0.045, 0x7a4524, [x + dx, 0.16, z + dz]);
    }
  },
  dog(b) {
    // One of Istanbul's big sleeping street dogs, with its ear tag.
    b.pill(0.29, 0.5, 0xd8a25e, [0, 0.29, -0.42], { r: [0, 0, Math.PI / 2] });
    b.ball(0.26, 0xf0d2a0, [-0.05, 0.2, -0.27], { s: [1.6, 0.7, 0.8] });
    b.ball(0.24, 0xd8a25e, [0.52, 0.3, -0.25]);
    b.ball(0.13, 0xf0d2a0, [0.64, 0.23, -0.1], { s: [1, 0.8, 1.1] });
    b.ball(0.055, INK, [0.69, 0.27, 0.02], { seg: 6 });
    for (const x of [0.38, 0.66]) b.box(0.1, 0.17, 0.05, 0x9c6631, [x, 0.47, -0.3], { r: [0.5, 0, 0] });
    b.box(0.07, 0.07, 0.03, 0xffe14d, [0.4, 0.51, -0.24]);
    b.box(0.09, 0.015, 0.02, INK, [0.45, 0.35, -0.02]);
    for (const x of [-0.3, 0.12]) b.pill(0.075, 0.25, 0xc98f4a, [x, 0.09, -0.1], { r: [Math.PI / 2, 0, 0.3] });
    b.pill(0.06, 0.3, 0xc98f4a, [-0.62, 0.12, -0.3], { r: [0, 0.6, Math.PI / 2] });
  },
  laundry(b) {
    for (const x of [-0.68, 0.68]) b.cyl(0.045, 0.055, 2.7, 0x7a4524, [x, 1.35, -0.2], { seg: 7 });
    b.box(1.4, 0.03, 0.03, 0xffffff, [0, 2.55, -0.2]);
    b.box(0.46, 1.15, 0.05, 0xff5e8e, [-0.42, 1.95, -0.2], { shade: 0.85 });
    b.box(0.42, 1.1, 0.05, 0x3fd0d4, [0.04, 1.98, -0.17], { shade: 0.85 });
    b.box(0.17, 0.4, 0.05, 0x3fd0d4, [-0.2, 2.33, -0.17], { r: [0, 0, -0.5] });
    b.box(0.17, 0.4, 0.05, 0x3fd0d4, [0.28, 2.33, -0.17], { r: [0, 0, 0.5] });
    b.box(0.17, 1.1, 0.05, 0xffe14d, [0.42, 1.98, -0.2], { shade: 0.85 });
    b.box(0.17, 1.1, 0.05, 0xffe14d, [0.61, 1.98, -0.2], { shade: 0.85 });
    for (let i = 0; i < 6; i += 1) b.box(0.03, 0.12, 0.09, 0xf2c98a, [-0.6 + i * 0.24, 2.55, -0.2]);
  },
  rugs(b) {
    for (const x of [-0.69, 0.69]) b.cyl(0.05, 0.06, 2.75, 0x5c3018, [x, 1.38, -0.2], { seg: 7 });
    b.cyl(0.05, 0.05, 1.5, 0x5c3018, [0, 2.62, -0.2], { r: [0, 0, Math.PI / 2], seg: 7 });
    b.box(1.24, 1.26, 0.06, 0xa81733, [0, 1.98, -0.2], { shade: 0.85 });
    b.box(1.06, 1.08, 0.08, 0xf2bd4a, [0, 1.98, -0.2]);
    b.box(0.94, 0.96, 0.1, 0x16407c, [0, 1.98, -0.2]);
    for (const [s, c] of [[0.52, 0xf2bd4a], [0.4, 0xa81733], [0.2, 0xfff0cf]] as const) b.box(s, s, 0.11 + (0.55 - s) * 0.1, c, [0, 1.98, -0.2], { r: [0, 0, Math.PI / 4] });
    for (let i = 0; i < 9; i += 1) b.box(0.05, 0.12, 0.03, 0xfff0cf, [-0.56 + i * 0.14, 1.3, -0.2]);
  },
  banner(b) {
    for (const x of [-0.69, 0.69]) {
      b.cyl(0.045, 0.06, 2.8, 0x2b4a3f, [x, 1.4, -0.2], { seg: 7 });
      b.ball(0.11, 0xffd98a, [x, 2.86, -0.2], { glow: 2 });
    }
    b.box(1.36, 1.0, 0.09, 0xe8302a, [0, 2.0, -0.2]);
    b.box(1.24, 0.88, 0.11, 0xfff3d6, [0, 2.0, -0.2]);
    for (let i = 0; i < 5; i += 1) b.box(0.18, 0.3, 0.13, [0xe8302a, 0x1f7fc4][i % 2], [-0.46 + i * 0.23, 2.14, -0.2]);
    b.box(1.0, 0.09, 0.13, INK, [0, 1.8, -0.2]);
    for (let i = 0; i < 8; i += 1) b.bead(0.05, i % 2 ? 0xffe14d : 0xff5e8e, [-0.56 + i * 0.16, 1.47, -0.14], { glow: 2.4 });
  },
  cart(b) {
    // The red simit cart.
    b.box(1.2, 0.7, 1.5, 0xd8262a, [0, 0.8, -0.9]);
    b.box(1.24, 0.1, 1.54, 0xffd35a, [0, 0.48, -0.9]);
    b.box(1.24, 0.08, 1.54, 0xffd35a, [0, 1.16, -0.9]);
    for (let i = 0; i < 3; i += 1) b.box(0.22, 0.3, 0.03, 0xfff3d6, [-0.36 + i * 0.36, 0.82, -0.14]);
    for (const x of [-0.55, 0.55]) for (const z of [-0.2, -1.6]) b.box(0.05, 1.0, 0.05, 0xffd35a, [x, 1.7, z]);
    b.box(1.02, 0.55, 1.3, 0xffe9b8, [0, 1.46, -0.9], { glow: 0.55 });
    for (let i = 0; i < 4; i += 1) for (let j = 0; j < 2; j += 1) b.ring(0.13, 0.048, 0xb5651d, [-0.36 + i * 0.24, 1.36 + j * 0.27, -0.23], { seg: 12 });
    for (let i = 0; i < 6; i += 1) b.box(0.25, 0.07, 1.8, i % 2 ? 0xffffff : 0xd8262a, [-0.625 + i * 0.25, 2.28 + (i === 0 || i === 5 ? -0.08 : 0), -0.9]);
    for (let i = 0; i < 6; i += 1) b.box(0.25, 0.2, 0.04, i % 2 ? 0xffffff : 0xd8262a, [-0.625 + i * 0.25, 2.14, 0]);
    wheels(b, 0.64, [-0.45, -1.35], 0.38);
  },
  doner(b) {
    b.box(1.25, 0.95, 1.1, 0xe9edf0, [0, 0.48, -0.75]);
    b.box(1.29, 0.09, 1.14, 0xffb020, [0, 0.97, -0.75]);
    b.box(1.1, 0.4, 0.03, 0xd8262a, [0, 0.5, -0.19]);
    for (let i = 0; i < 4; i += 1) b.box(0.16, 0.2, 0.04, 0xfff3d6, [-0.36 + i * 0.24, 0.5, -0.17]);
    b.box(0.95, 1.05, 0.1, 0x30303a, [0, 1.55, -1.15]);
    for (let i = 0; i < 4; i += 1) b.box(0.82, 0.12, 0.05, 0xff5a1f, [0, 1.2 + i * 0.23, -1.08], { glow: 2.4 });
    b.cyl(0.36, 0.17, 0.95, 0xa9572a, [0, 1.55, -0.72], { seg: 14 });
    for (let i = 0; i < 6; i += 1) b.cyl(0.21 + i * 0.03, 0.2 + i * 0.03, 0.05, i % 2 ? 0xd98a4a : 0x7d3a1a, [0, 1.18 + i * 0.145, -0.72], { seg: 14 });
    b.cyl(0.025, 0.025, 1.3, 0xd5dae0, [0, 1.6, -0.72], { seg: 6 });
    b.ball(0.1, 0xe2331f, [0, 2.1, -0.72]);
    b.box(1.4, 0.08, 1.3, 0xd8262a, [0, 2.4, -0.72]);
    for (const x of [-0.6, 0.6]) b.box(0.05, 1.4, 0.05, 0xd5dae0, [x, 1.7, -0.25]);
  },
  taxi(b) {
    // Istanbul yellow, coming the wrong way.
    b.box(1.32, 0.5, 4.1, 0xffc21a, [0, 0.58, -2.1]);
    b.box(1.18, 0.46, 2.1, 0xffc21a, [0, 1.05, -2.3]);
    b.box(1.2, 0.36, 1.9, 0x24374a, [0, 1.06, -2.3], { shade: 1 });
    b.box(1.02, 0.38, 0.06, 0x8fc4dc, [0, 1.05, -1.22], { r: [-0.35, 0, 0] });
    for (let i = 0; i < 9; i += 1) for (const x of [-0.67, 0.67]) b.box(0.02, 0.09, 0.2, i % 2 ? INK : 0xffffff, [x, 0.66 + (i % 2) * 0.001, -0.5 - i * 0.4]);
    b.box(0.5, 0.2, 0.22, 0xfff3b0, [0, 1.42, -2.2], { glow: 2.2 });
    b.box(0.34, 0.09, 0.24, INK, [0, 1.42, -2.2]);
    for (const x of [-0.46, 0.46]) b.ball(0.13, 0xfff6c9, [x, 0.62, -0.05], { s: [1.2, 1, 0.5], glow: 2.6 });
    b.box(0.52, 0.16, 0.05, INK, [0, 0.58, -0.03]);
    b.box(1.34, 0.12, 0.1, 0x3a3f48, [0, 0.38, -0.05]);
    b.box(0.34, 0.1, 0.04, 0xffffff, [0, 0.4, 0.01]);
    wheels(b, 0.62, [-0.8, -3.35]);
  },
  dolmus(b) {
    // The shared minibus, parked where it should not be.
    b.box(1.36, 1.55, 5, 0x2f8fd0, [0, 1.15, -2.6]);
    b.box(1.38, 0.5, 5.02, 0xf6f8fa, [0, 1.95, -2.6]);
    b.box(1.38, 0.1, 5.04, 0xffd35a, [0, 1.05, -2.6]);
    b.box(1.16, 0.62, 0.05, 0x1d2d3d, [0, 1.62, -0.08], { shade: 1 });
    for (const x of [-0.7, 0.7]) for (let i = 0; i < 4; i += 1) b.box(0.02, 0.5, 0.85, 0x1d2d3d, [x, 1.62, -0.9 - i * 1.1], { shade: 1 });
    for (const x of [-0.48, 0.48]) b.box(0.26, 0.2, 0.05, 0xff3a30, [x, 0.75, -0.08], { glow: 2 });
    b.box(0.7, 0.2, 0.05, 0xfff1a8, [0, 2.08, -0.06], { glow: 1.6 });
    b.box(1.2, 0.1, 3.6, 0xc8ccd2, [0, 2.27, -2.7]);
    b.box(0.6, 0.35, 0.8, 0xa5682c, [-0.2, 2.45, -2], { r: [0, 0.2, 0] });
    b.box(0.5, 0.3, 0.6, 0xd42045, [0.25, 2.43, -3.1]);
    b.box(0.4, 0.13, 0.03, 0xffffff, [0, 0.55, -0.07]);
    wheels(b, 0.62, [-1, -4.1], 0.37);
  },
  tram(b) {
    // The nostalgic red tram of İstiklal.
    b.box(1.38, 1.15, 9.6, 0xc4161c, [0, 1.0, -5]);
    b.box(1.36, 0.9, 9.4, 0xfff1d0, [0, 2.0, -5]);
    b.box(1.4, 0.07, 9.64, 0xffd35a, [0, 1.56, -5]);
    b.box(1.4, 0.07, 9.64, 0xffd35a, [0, 0.62, -5]);
    for (const x of [-0.7, 0.7]) for (let i = 0; i < 7; i += 1) b.box(0.02, 0.62, 0.95, 0xffdf9a, [x, 2.02, -1.1 - i * 1.3], { glow: 1.1 });
    for (const x of [-0.42, 0, 0.42]) b.box(0.36, 0.62, 0.03, 0x37485c, [x, 2.02, -0.28], { shade: 1 });
    b.box(1.48, 0.2, 9.9, 0x8e0f14, [0, 2.55, -5]);
    b.box(1.0, 0.22, 7, 0xb8bcc4, [0, 2.74, -5]);
    b.ball(0.17, 0xfff6c9, [0, 1.18, -0.16], { glow: 2.6 });
    b.box(0.5, 0.18, 0.04, 0xffffff, [0, 2.42, -0.03], { glow: 0.8 });
    b.box(0.36, 0.06, 0.05, INK, [0, 2.42, -0.02]);
    b.box(1.2, 0.18, 0.2, INK, [0, 0.36, -0.12]);
    b.box(0.04, 1.3, 0.04, INK, [0, 3.3, -5], { r: [0.6, 0, 0] });
    wheels(b, 0.55, [-1.8, -3, -7, -8.2], 0.3);
  },
  scooter(b) {
    // A delivery rider, late with somebody's lahmacun.
    b.cyl(0.29, 0.29, 0.13, INK, [0, 0.29, -0.3], { r: [0, 0, Math.PI / 2] });
    b.cyl(0.29, 0.29, 0.13, INK, [0, 0.29, -1.5], { r: [0, 0, Math.PI / 2] });
    b.box(0.36, 0.3, 1.0, 0x19b3a6, [0, 0.48, -0.98]);
    b.box(0.42, 0.72, 0.1, 0x19b3a6, [0, 0.72, -0.45], { r: [-0.22, 0, 0] });
    b.cyl(0.035, 0.035, 0.85, 0xc9ced6, [0, 1.12, -0.55], { r: [0, 0, Math.PI / 2], seg: 6 });
    b.ball(0.12, 0xfff6c9, [0, 1.02, -0.36], { glow: 2.6 });
    b.box(0.34, 0.1, 0.6, INK, [0, 0.72, -1.1]);
    b.pill(0.21, 0.36, 0xff7a1a, [0, 1.16, -1.02]);
    for (const x of [-0.24, 0.24]) {
      b.pill(0.07, 0.36, 0xff7a1a, [x, 1.22, -0.8], { r: [1.2, 0, 0] });
      b.pill(0.09, 0.34, 0x2b3a67, [x * 0.8, 0.7, -0.75], { r: [0.7, 0, 0] });
    }
    b.ball(0.23, 0xffe14d, [0, 1.68, -1.0]);
    b.box(0.32, 0.14, 0.1, 0x20303f, [0, 1.67, -0.82], { shade: 1 });
    b.box(0.66, 0.6, 0.56, 0xe8302a, [0, 1.15, -1.6]);
    b.box(0.5, 0.26, 0.58, 0xfff3d6, [0, 1.17, -1.6]);
  },
};

export function obstacleGeometry(kind: ObstacleKind): THREE.BufferGeometry {
  const b = new Builder();
  MAKE[kind](b);
  return b.build();
}

export function bowlGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  b.add(new THREE.SphereGeometry(0.3, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0x2487d6, [0, 0, 0], { s: [1, 0.8, 1], glow: 0.3 });
  b.ring(0.3, 0.035, 0xffffff, [0, 0, 0], { r: [Math.PI / 2, 0, 0], seg: 14, glow: 0.3 });
  b.dome(0.27, 0xffc93d, [0, 0, 0], { s: [1, 0.85, 1], glow: 0.7 });
  for (let i = 0; i < 9; i += 1) {
    const a = i * 2.4;
    const r = 0.05 + (i % 4) * 0.05;
    b.box(0.03, 0.03, 0.09, i % 3 ? 0xfffbe6 : 0xff7a1a, [Math.cos(a) * r, 0.23 - r * 0.42, Math.sin(a) * r], { r: [0.2, a, 0], glow: 0.7 });
  }
  b.ball(0.08, 0xb5531f, [0.08, 0.2, 0.08], { glow: 0.3 });
  b.bead(0.045, 0x3cc452, [-0.12, 0.18, 0.1], { glow: 0.6 });
  return b.build();
}

/** The things that fly: thrown from one lane into another. */
export function throwGeometry(kind: string): THREE.BufferGeometry {
  const b = new Builder();
  if (kind === "beer") {
    b.cyl(0.17, 0.17, 0.5, 0x8a4a12, [0, 0, 0], { glow: 0.4 });
    b.cyl(0.06, 0.15, 0.2, 0x8a4a12, [0, 0.34, 0], { glow: 0.4 });
    b.cyl(0.06, 0.06, 0.18, 0x8a4a12, [0, 0.5, 0], { glow: 0.4 });
    b.cyl(0.075, 0.075, 0.05, 0xffe14d, [0, 0.6, 0], { glow: 0.6 });
    b.cyl(0.178, 0.178, 0.26, 0xfff3d6, [0, -0.02, 0], { glow: 0.3 });
    b.cyl(0.182, 0.182, 0.1, 0xe8302a, [0, -0.02, 0], { glow: 0.3 });
  } else if (kind === "cat") {
    catInto(b, 0xff9d3b);
  } else if (kind === "syrup") {
    b.add(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 4), 0xc97b1f, [0, 0, 0], { glow: 0.3 });
    b.add(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 4), 0xffc93d, [0, 0.13, 0], { glow: 0.7 });
    b.bead(0.09, 0x5fc23c, [0, 0.2, 0], { glow: 0.5 });
    b.ball(0.1, 0xffc93d, [0.2, -0.12, 0.1], { glow: 0.7 });
  } else {
    b.add(new THREE.ConeGeometry(0.13, 0.75, 10), 0xf0241c, [0, -0.1, 0], { r: [Math.PI, 0, 0.12], glow: 0.7 });
    b.ball(0.15, 0xf0241c, [0, 0.28, 0], { glow: 0.7 });
    b.cyl(0.03, 0.05, 0.22, 0x3cc452, [0.02, 0.47, 0], { r: [0, 0, -0.3], glow: 0.4 });
    b.cyl(0.13, 0.08, 0.06, 0x3cc452, [0, 0.4, 0], { glow: 0.4 });
  }
  return b.build();
}

/** A sitting street cat, facing the camera. */
export function catInto(b: Builder, color: number, [x, y, z] = [0, 0, 0] as [number, number, number], s = 1) {
  b.ball(0.2 * s, color, [x, y + 0.2 * s, z], { s: [0.9, 1.15, 1] });
  b.ball(0.17 * s, color, [x, y + 0.52 * s, z + 0.05 * s]);
  for (const e of [-1, 1]) {
    b.add(new THREE.ConeGeometry(0.06 * s, 0.13 * s, 4), color, [x + e * 0.1 * s, y + 0.68 * s, z + 0.04 * s]);
    b.bead(0.032 * s, 0xb9f77a, [x + e * 0.065 * s, y + 0.55 * s, z + 0.2 * s], { glow: 1.2 });
    b.pill(0.045 * s, 0.14 * s, color, [x + e * 0.08 * s, y + 0.1 * s, z + 0.17 * s]);
  }
  b.bead(0.022 * s, 0xff5e8e, [x, y + 0.49 * s, z + 0.215 * s]);
  b.ball(0.1 * s, 0xfff3e0, [x, y + 0.28 * s, z + 0.12 * s], { s: [0.8, 1.2, 0.8] });
  b.pill(0.04 * s, 0.3 * s, color, [x + 0.2 * s, y + 0.2 * s, z - 0.1 * s], { r: [0.4, 0, -0.5] });
}

/**
 * The biryani pot: a copper kazan as wide as the street, bouncing after
 * everyone in a very bad mood.
 */
export class Pot {
  group = new THREE.Group();
  private pot = new THREE.Group();
  private pupils: THREE.Mesh;
  /** Half its depth. It is an oval, so its front is nearly flat across the lanes. */
  static R = 5;

  constructor() {
    const tex = canvasTexture(2048, 512, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 512);
      [["#ffd9a0", 0], ["#e58a48", 0.12], ["#c8622c", 0.55], ["#7d3213", 1]].forEach(([k, at]) => g.addColorStop(at as number, k as string));
      c.fillStyle = g;
      c.fillRect(0, 0, 2048, 512);
      // Hammer marks.
      for (let y = 0; y < 14; y += 1) for (let x = 0; x < 58; x += 1) {
        const px = x * 36 + (y % 2) * 18;
        const py = 24 + y * 36;
        c.fillStyle = "rgba(255,226,170,0.2)";
        c.beginPath();
        c.ellipse(px - 3, py - 4, 13, 12, 0, 0, 7);
        c.fill();
        c.fillStyle = "rgba(90,30,8,0.16)";
        c.beginPath();
        c.ellipse(px + 3, py + 4, 13, 12, 0, 0, 7);
        c.fill();
      }
      // An engraved band of tulips round the shoulder.
      c.fillStyle = "#7a2c10";
      c.fillRect(0, 52, 2048, 84);
      c.fillStyle = "#ffd35a";
      c.fillRect(0, 50, 2048, 7);
      c.fillRect(0, 131, 2048, 7);
      for (let x = 0; x < 2048; x += 64) {
        c.save();
        c.translate(x + 32, 95);
        for (const a of [-0.5, 0, 0.5]) {
          c.save();
          c.rotate(a);
          c.beginPath();
          c.ellipse(0, -10, 6, 19, 0, 0, 7);
          c.fill();
          c.restore();
        }
        c.fillRect(-2, 6, 4, 24);
        c.restore();
      }
    });
    tex.wrapS = THREE.RepeatWrapping;
    const copper = bend(new THREE.MeshLambertMaterial({ map: tex, emissive: 0x5a2208, emissiveIntensity: 0.5 }), "pot");
    const shape = [[0.05, 0], [0.7, 0.05], [0.88, 0.5], [0.97, 1.4], [1, 2.6], [0.99, 4], [0.94, 5], [0.9, 5.4], [0.97, 5.75], [0.97, 6]].map(([x, y]) => new THREE.Vector2(x, y));
    const body = new THREE.Mesh(new THREE.LatheGeometry(shape, 56), copper);
    body.scale.set(13.2, 1, Pot.R);
    this.pot.add(body);

    const b = new Builder();
    // Rim, handles, and more biryani than the pot can hold.
    b.ring(1, 0.035, 0xffd0a0, [0, 6, 0], { r: [Math.PI / 2, 0, 0], s: [12.9, 4.9, 9], seg: 48 });
    for (const x of [-1, 1]) b.ring(1.5, 0.32, 0xffc27a, [x * 13.1, 4.4, 0], { seg: 18 });
    b.add(new THREE.SphereGeometry(1, 30, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xffb92e, [0, 5.7, 0], { s: [12.2, 1.9, 4.5], shade: 0.7 });
    for (let i = 0; i < 170; i += 1) {
      const a = i * 2.399;
      const r = Math.sqrt((i + 0.5) / 170);
      const y = 5.75 + Math.sqrt(1 - r * r * 0.96) * 1.9;
      b.box(0.75, 0.2, 0.22, [0xfff6d8, 0xffd24a, 0xff9a1f, 0xffe9a8][i % 4], [Math.cos(a) * r * 12, y, Math.sin(a) * r * 4.4], { r: [0.2 * Math.sin(i), i * 1.7, 0.25 * Math.cos(i)] });
    }
    for (let i = 0; i < 15; i += 1) {
      const a = i * 2.399 + 0.8;
      const r = Math.sqrt((i + 0.5) / 15) * 0.82;
      const at: [number, number, number] = [Math.cos(a) * r * 12, 5.85 + Math.sqrt(1 - r * r) * 1.9, Math.sin(a) * r * 4.4];
      if (i % 3 === 0) b.pill(0.42, 0.6, 0x9c4a1c, at, { r: [i, i * 2, 1.2] }).cyl(0.11, 0.11, 1.3, 0xfff3dc, [at[0] + 0.5, at[1] + 0.35, at[2]], { r: [0, 0, 1], seg: 6 });
      else if (i % 3 === 1) b.ball(0.45, 0xfff8ea, at, { s: [1.2, 0.8, 1] }).ball(0.26, 0xffb01f, [at[0], at[1] + 0.22, at[2]]);
      else b.rock(0.34, 0x3cc452, at, { s: [1.7, 0.6, 1] });
    }
    // The face. It is looking at you.
    const front = -Pot.R;
    for (const x of [-1, 1]) {
      b.ball(1.25, 0xffffff, [x * 3.1, 3.1, front + 0.35], { s: [1.15, 1, 0.42], glow: 0.55, seg: 20 });
      b.box(3.5, 0.62, 0.7, 0x3a1206, [x * 3.0, 4.35, front - 0.12], { r: [0, 0, x * 0.42] });
    }
    b.ring(1.9, 0.26, 0x3a1206, [0, 0.55, front - 0.02], { arc: Math.PI, s: [1.5, 0.7, 1], seg: 20 });
    for (let i = 0; i < 5; i += 1) b.box(0.55, 0.42, 0.24, 0xfff6e0, [-1.6 + i * 0.8, 1.28 + Math.sin(((i + 0.5) / 5) * Math.PI) * 0.4, front - 0.12]);
    this.pot.add(new THREE.Mesh(b.build(), worldMaterial()));
    const p = new Builder();
    for (const x of [-1, 1]) p.ball(0.52, 0x1a0508, [x * 3.1, 2.9, front - 0.1], { s: [1, 1.1, 0.4] }).ball(0.16, 0xffffff, [x * 3.1 + 0.18, 3.12, front - 0.3], { glow: 1 });
    this.pupils = new THREE.Mesh(p.build(), worldMaterial());
    this.pot.add(this.pupils);
    this.group.add(this.pot);

    // The rice it pushes along in front.
    const rice = new Builder();
    for (let i = 0; i < 110; i += 1) {
      const x = -12.8 + ((i * 7.31) % 25.6);
      const bow = Pot.R * Math.sqrt(Math.max(0, 1 - (x / 13.4) ** 2));
      rice.rock(0.28 + (i % 5) * 0.1, [0xffc93d, 0xfff3d0, 0xffa51f, 0xffdf80][i % 4], [x, 0.1 + (i % 3) * 0.13, -bow + 0.3 - (i % 5) * 0.16], { s: [1.3, 0.65, 1], shade: 0.7 });
    }
    this.group.add(new THREE.Mesh(rice.build(), worldMaterial()));
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(33, 17), bend(new THREE.MeshBasicMaterial({ map: softDot(), color: 0x000000, transparent: true, opacity: 0.75, depthWrite: false }), "blob"));
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = 0.05;
    this.group.add(shade);
  }

  /** `dist` is its front edge, the bit that does the cooking; `eye` is who it is after. */
  set(dist: number, time: number, eye: number) {
    this.group.position.set(0, 0, -dist + Pot.R);
    const hop = Math.abs(Math.sin(time * 5.5));
    this.pot.position.y = hop * 0.55;
    this.pot.rotation.set(-0.05 - hop * 0.05, 0, Math.sin(time * 5.5) * 0.028);
    this.pot.scale.set(1 + (1 - hop) * 0.012, 0.96 + hop * 0.06, 1);
    this.pupils.position.x = THREE.MathUtils.clamp(eye / 14, -0.6, 0.6);
  }
}
