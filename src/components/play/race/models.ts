import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rng } from "@/lib/play/race/sim";
import { grain } from "./post";

/*
 * Everything you see, modelled in code. Each object is many small shapes
 * melted into one geometry with colour baked into its vertices, so a whole
 * street of trams and tea stalls costs a phone about thirty draw calls.
 */

/* --- one material, bent ------------------------------------------------------ */

/** x: how hard the street curves sideways. y: how fast it drops over the horizon. */
export const bend = { value: new THREE.Vector2(0, 0.0006) };

export function bendable<T extends THREE.Material>(mat: T, extra?: (s: THREE.WebGLProgramParametersWithUniforms) => void): T {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBend = bend;
    shader.vertexShader = "uniform vec2 uBend;\n" + shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
       float bendZ = mvPosition.z * mvPosition.z;
       mvPosition.x += bendZ * uBend.x;
       mvPosition.y -= bendZ * uBend.y;
       gl_Position = projectionMatrix * mvPosition;`,
    );
    extra?.(shader);
  };
  // Otherwise two materials that differ only in `extra` would share a program.
  mat.customProgramCacheKey = () => `bend${extra ?? ""}`;
  return mat;
}

/** Vertex attribute `glow`: above zero shines on its own, below zero is metal. */
export function makePaint(opts: THREE.MeshStandardMaterialParameters = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, ...opts });
  return bendable(mat, (s) => {
    grain(s, 7, 0.02, 0.22);
    s.vertexShader = "attribute float glow;\nvarying float vGlow;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = glow;");
    s.fragmentShader = "varying float vGlow;\n" + s.fragmentShader
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = max(metalnessFactor, clamp(-vGlow, 0.0, 1.0));")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.28, clamp(-vGlow, 0.0, 1.0));")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
         totalEmissiveRadiance += vColor.rgb * max(vGlow, 0.0);
         float rim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
         totalEmissiveRadiance += rim * vec3(0.42, 0.2, 0.34) * (0.35 + diffuseColor.rgb);`,
      );
  });
}

/* --- the builder ---------------------------------------------------------------- */

type Opt = { rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number; glow?: number; seg?: number; r?: number; arc?: number };

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();

export class Shape {
  private parts: THREE.BufferGeometry[] = [];

  /** Soft edges are for things you pass close to. The city does without. */
  constructor(private soft = true) {}

  add(geo: THREE.BufferGeometry, x: number, y: number, z: number, color: number, o: Opt = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    Q.setFromEuler(E.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0));
    g.applyMatrix4(M.compose(new THREE.Vector3(x, y, z), Q, new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1)));
    const n = g.attributes.position.count;
    const c = new THREE.Color(color);
    const col = new Float32Array(n * 3);
    const glow = new Float32Array(n).fill(o.glow ?? 0);
    for (let i = 0; i < n; i += 1) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("glow", new THREE.BufferAttribute(glow, 1));
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, o: Opt = {}) {
    const r = o.r ?? Math.min(w, h, d) * 0.18;
    const geo = this.soft && r > 0.012 && !o.seg ? new RoundedBoxGeometry(w, h, d, r < 0.07 ? 1 : 2, r) : new THREE.BoxGeometry(w, h, d, 1, 1, o.seg ?? 1);
    return this.add(geo, x, y, z, color, o);
  }
  ball(r: number, x: number, y: number, z: number, color: number, o: Opt = {}) {
    const s = o.seg ?? 14;
    return this.add(new THREE.SphereGeometry(r, s, Math.max(6, Math.round(s * 0.7))), x, y, z, color, o);
  }
  cyl(top: number, bottom: number, h: number, x: number, y: number, z: number, color: number, o: Opt = {}) {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, o.seg ?? 14), x, y, z, color, o);
  }
  cap(r: number, len: number, x: number, y: number, z: number, color: number, o: Opt = {}) {
    return this.add(new THREE.CapsuleGeometry(r, len, 4, o.seg ?? 12), x, y, z, color, o);
  }
  ring(R: number, r: number, x: number, y: number, z: number, color: number, o: Opt = {}) {
    return this.add(new THREE.TorusGeometry(R, r, 7, o.seg ?? 20, o.arc ?? Math.PI * 2), x, y, z, color, o);
  }
  lathe(pts: [number, number][], x: number, y: number, z: number, color: number, o: Opt = {}) {
    return this.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), o.seg ?? 20), x, y, z, color, o);
  }
  /** A lock of hair: a tube through these points, fat in the middle and thin at the tip. */
  lock(pts: [number, number, number][], r: number, color: number, o: Opt = {}) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const n = o.seg ?? 14;
    const around = 7;
    const geo = new THREE.TubeGeometry(curve, n, r, around, false);
    const at = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i <= n; i += 1) {
      const c = curve.getPointAt(i / n);
      const k = Math.min(1, 0.55 + (i / n) * 3) * (1 - Math.max(0, i / n - 0.6) ** 1.5 * 3.4);
      for (let j = 0; j <= around; j += 1) {
        const q = i * (around + 1) + j;
        v.fromBufferAttribute(at, q).sub(c).multiplyScalar(k).add(c);
        at.setXYZ(q, v.x, v.y, v.z);
      }
    }
    return this.add(geo, 0, 0, 0, color, o);
  }
  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return g;
  }
}

/* --- things in the way: [jump over, slide under, go round], by lane ------------------------ */

function cat(s: Shape, x: number, y: number, z: number, color: number, ry = 0) {
  const at = (dx: number, dz: number): [number, number] => [x + dx * Math.cos(ry) + dz * Math.sin(ry), z - dx * Math.sin(ry) + dz * Math.cos(ry)];
  const [hx, hz] = at(0, 0.2);
  s.ball(0.2, x, y + 0.18, z, color, { sy: 1.05, sz: 1.15, ry });
  s.ball(0.14, hx, y + 0.44, hz, color);
  for (const e of [-0.08, 0.08]) {
    const [ex, ez] = at(e, 0.2);
    s.cyl(0, 0.055, 0.12, ex, y + 0.6, ez, color, { seg: 4 });
    const [gx, gz] = at(e * 0.6, 0.33);
    s.ball(0.022, gx, y + 0.46, gz, 0xb8ff5a, { glow: 1.5, seg: 6 });
  }
  const [tx, tz] = at(0.2, -0.16);
  s.cap(0.04, 0.3, tx, y + 0.12, tz, color, { rz: 1.3, ry });
}

export function jumpShapes(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  let s = new Shape();
  // İstiklal: a simit tray on trestles.
  s.box(1.8, 0.1, 0.8, 0, 0.62, 0, 0xb3713a).box(1.8, 0.16, 0.06, 0, 0.72, 0.4, 0xd23b3b).box(1.8, 0.16, 0.06, 0, 0.72, -0.4, 0xd23b3b);
  for (const x of [-0.7, 0.7]) s.box(0.08, 0.72, 0.08, x, 0.32, 0.2, 0x7a4a26, { rx: 0.3 }).box(0.08, 0.72, 0.08, x, 0.32, -0.2, 0x7a4a26, { rx: -0.3 });
  for (let i = 0; i < 6; i += 1) s.ring(0.14, 0.055, -0.7 + i * 0.28, 0.73 + (i % 2) * 0.06, i % 2 ? 0.12 : -0.12, 0xd98a2b, { rx: Math.PI / 2 - 0.2, seg: 12 });
  out.push(s.done());
  // Kapalıçarşı: rolled carpets.
  s = new Shape();
  const rugs = [0xb3202f, 0x1c5f8f, 0xd99a2b];
  [[0, 0.24, 0.24], [0, 0.24, -0.24], [0, 0.62, 0]].forEach(([x, y, z], i) => {
    s.cyl(0.24, 0.24, 1.9, x, y, z, rugs[i], { rz: Math.PI / 2, seg: 16 });
    for (const e of [-0.97, 0.97]) s.ring(0.14, 0.03, e, y, z, 0xf6e3b8, { ry: Math.PI / 2 }).cyl(0.05, 0.05, 0.02, e, y, z, 0x5a2a1a, { rz: Math.PI / 2 });
    for (const b of [-0.6, 0, 0.6]) s.cyl(0.247, 0.247, 0.1, b, y, z, 0xf6e3b8, { rz: Math.PI / 2, seg: 16 });
  });
  out.push(s.done());
  // Karaköy: the morning's fish on ice.
  s = new Shape();
  for (const x of [-0.5, 0.5]) {
    s.box(0.94, 0.5, 0.8, x, 0.27, 0, 0x2a8fd0, { r: 0.05 }).box(0.8, 0.1, 0.66, x, 0.52, 0, 0xe9f8ff, { glow: 0.1 });
    for (let i = 0; i < 4; i += 1) s.ball(0.13, x - 0.27 + i * 0.18, 0.64, i % 2 ? 0.08 : -0.08, i % 2 ? 0xb9c8d6 : 0xff8f7a, { sx: 0.55, sz: 2, ry: 0.3, glow: -0.6 }).cyl(0, 0.09, 0.14, x - 0.33 + i * 0.18, 0.64, i % 2 ? 0.36 : 0.2, 0x8a9aab, { rx: 1.4, seg: 4 });
  }
  out.push(s.done());
  // Balat: a sofa somebody put out, and the cats who live on it.
  s = new Shape();
  s.box(1.9, 0.34, 0.8, 0, 0.27, 0, 0x2f8f7f, { r: 0.1 }).box(1.9, 0.5, 0.22, 0, 0.5, -0.32, 0x267566, { r: 0.09 });
  for (const x of [-0.88, 0.88]) s.box(0.22, 0.5, 0.8, x, 0.38, 0, 0x267566, { r: 0.09 });
  cat(s, -0.35, 0.42, 0.05, 0xff9a3d, 0.4);
  cat(s, 0.4, 0.42, 0.05, 0xf4efe6, -0.5);
  out.push(s.done());
  // Taksim: roadworks, naturally.
  s = new Shape();
  for (const y of [0.42, 0.74]) for (let i = 0; i < 6; i += 1) s.box(0.325, 0.22, 0.1, -0.81 + i * 0.325, y, 0, i % 2 ? 0xffffff : 0xff4a1f, { r: 0.01, glow: 0.15 });
  for (const x of [-0.75, 0.75]) s.box(0.1, 0.95, 0.1, x, 0.46, 0, 0x33333f).box(0.14, 0.08, 0.7, x, 0.05, 0, 0x33333f).ball(0.12, x, 1, 0, 0xffa31f, { glow: 3 });
  out.push(s.done());
  return out;
}

export function slideShapes(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const posts = (s: Shape, color: number, top = 3) => {
    for (const x of [-0.98, 0.98]) s.cyl(0.07, 0.09, top, x, top / 2, 0, color).ball(0.12, x, top, 0, 0xffd23f, { glow: -0.9 });
  };
  let s = new Shape();
  // İstiklal: strings of dried peppers and aubergines.
  posts(s, 0x7a4a26);
  s.box(2.1, 0.12, 0.12, 0, 2.85, 0, 0x7a4a26);
  for (let i = 0; i < 8; i += 1) for (let j = 0; j < 5; j += 1) s.ball(0.12, -0.84 + i * 0.24, 2.62 - j * 0.28, (j % 2) * 0.08 - 0.04, i % 3 === 1 ? 0x5a2470 : 0xe02a2a, { sy: 1.35, seg: 8, glow: 0.12 });
  out.push(s.done());
  // Kapalıçarşı: mosaic lamps.
  s = new Shape();
  posts(s, 0x8f6a2a);
  s.box(2.1, 0.14, 0.14, 0, 2.95, 0, 0x8f6a2a, { glow: -0.8 });
  const lamp = [0xff3d6e, 0x2de2e6, 0xffc12e, 0x7a5cff, 0x4dff9e];
  for (let i = 0; i < 5; i += 1) {
    const x = -0.76 + i * 0.38;
    const y = i % 2 ? 1.62 : 2.12;
    s.cyl(0.012, 0.012, 2.9 - y, x, (2.9 + y) / 2, 0, 0xc99a3a).ball(0.2, x, y, 0, lamp[i], { glow: 1.7, seg: 12 }).ring(0.2, 0.02, x, y, 0, 0xffe39a, { glow: -1 }).ring(0.2, 0.02, x, y, 0, 0xffe39a, { ry: Math.PI / 2, glow: -1 }).cyl(0.06, 0.13, 0.12, x, y + 0.22, 0, 0xc99a3a, { glow: -1 }).cyl(0.02, 0.05, 0.12, x, y - 0.24, 0, 0xc99a3a, { glow: -1 });
  }
  out.push(s.done());
  // Karaköy: the fishermen's rods, lines out.
  s = new Shape();
  posts(s, 0x4a5a78);
  s.box(2.2, 0.55, 0.12, 0, 1.75, 0, 0x1d6fa8, { r: 0.04 }).box(2.2, 0.08, 0.14, 0, 2.06, 0, 0xffffff).box(2.2, 0.08, 0.14, 0, 1.45, 0, 0xffffff);
  for (let i = 0; i < 4; i += 1) s.ball(0.17, -0.72 + i * 0.48, 1.76, -0.02, 0xdfeaf2, { sz: 0.6, sx: 1.2, glow: -0.4 }).cyl(0, 0.12, 0.16, -0.52 + i * 0.48, 1.76, -0.02, 0xdfeaf2, { rz: 1.57, seg: 4 });
  for (let i = 0; i < 4; i += 1) s.cyl(0.018, 0.035, 2.6, -0.75 + i * 0.5, 2.9, -0.5, 0x2a2a33, { rx: -0.9 });
  out.push(s.done());
  // Balat: washing day.
  s = new Shape();
  posts(s, 0xc9c2b6);
  s.cyl(0.018, 0.018, 2, 0, 2.6, 0, 0xffffff, { rz: Math.PI / 2 });
  s.box(0.62, 0.86, 0.06, -0.6, 2.05, 0, 0xffd23f).box(0.24, 0.26, 0.06, -0.98, 2.34, 0, 0xffd23f, { rz: 0.6 }).box(0.24, 0.26, 0.06, -0.24, 2.34, 0, 0xffd23f, { rz: -0.6 });
  s.box(0.3, 1.05, 0.06, 0.08, 1.98, 0, 0x4a7fd6).box(0.3, 1.05, 0.06, 0.36, 1.98, 0, 0x4a7fd6);
  s.box(0.42, 0.7, 0.06, 0.78, 2.2, 0, 0xff6f91).ball(0.05, 0.78, 2.2, 0.05, 0xffffff);
  out.push(s.done());
  // Taksim: a low neon arrow over the kebab shop.
  s = new Shape();
  posts(s, 0x2b2b38);
  s.box(2.2, 0.95, 0.2, 0, 1.95, 0, 0x17111f, { r: 0.05 });
  s.box(2.1, 0.05, 0.05, 0, 2.38, 0.12, 0xff2e88, { glow: 3 }).box(2.1, 0.05, 0.05, 0, 1.52, 0.12, 0xff2e88, { glow: 3 });
  for (const x of [-0.6, 0, 0.6]) s.box(0.07, 0.36, 0.05, x - 0.1, 1.98, 0.13, 0x2de2e6, { rz: 0.7, glow: 3 }).box(0.07, 0.36, 0.05, x + 0.1, 1.98, 0.13, 0x2de2e6, { rz: -0.7, glow: 3 });
  out.push(s.done());
  return out;
}

export function blockShapes(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  let s = new Shape();
  // İstiklal: the red tram. Ten metres of it.
  s.box(1.8, 0.3, 10, 0, 0.35, 0, 0x22222c).box(1.9, 1.05, 10.2, 0, 1, 0, 0xc91f2c, { r: 0.16 }).box(1.84, 0.95, 10.1, 0, 1.95, 0, 0xf6ead2, { r: 0.12 });
  s.box(1.94, 0.1, 10.24, 0, 1.5, 0, 0xffd23f, { r: 0.02, glow: -0.7 }).box(1.7, 0.3, 9.8, 0, 2.55, 0, 0x8f1420, { r: 0.12 }).box(1, 0.2, 7, 0, 2.78, 0, 0xc91f2c);
  for (let i = 0; i < 7; i += 1) for (const x of [-0.93, 0.93]) s.box(0.05, 0.62, 0.98, x, 1.98, -4 + i * 1.33, 0xffd98a, { r: 0.01, glow: 1.1 });
  for (const z of [-5.12, 5.12]) {
    s.box(1.5, 0.62, 0.05, 0, 2, z * 0.995, 0xffe2a3, { r: 0.01, glow: 0.8 }).cyl(0.2, 0.2, 0.1, 0, 1.12, z, 0xfff6d0, { rx: Math.PI / 2, glow: 3 }).box(1, 0.24, 0.06, 0, 2.52, z * 0.98, 0x14141c, { r: 0.01 }).box(1.9, 0.24, 0.3, 0, 0.42, z, 0x2b2b36);
  }
  s.box(0.06, 0.9, 0.06, 0, 3.3, 0.4, 0x22222c, { rx: 0.7 }).box(0.06, 0.9, 0.06, 0, 3.3, -0.4, 0x22222c, { rx: -0.7 }).box(1.2, 0.05, 0.1, 0, 3.6, 0, 0x22222c);
  out.push(s.done());
  // Kapalıçarşı: a spice stall in full colour.
  s = new Shape();
  s.box(1.9, 0.85, 1.9, 0, 0.45, 0, 0x7a4524, { r: 0.05 });
  const spice = [0xe0311f, 0xffb21f, 0x7a9c2b, 0xc2541b, 0xf3d23b, 0x7b2d52];
  spice.forEach((c, i) => {
    const x = -0.6 + (i % 3) * 0.6;
    const z = i < 3 ? 0.5 : -0.35;
    s.cyl(0.28, 0.24, 0.24, x, 0.98, z, 0xe8d3a6).cyl(0, 0.27, 0.42, x, 1.28, z, c, { seg: 16 });
  });
  for (const x of [-0.88, 0.88]) for (const z of [-0.85, 0.85]) s.cyl(0.05, 0.05, 2.7, x, 1.4, z, 0xd9b36a);
  for (let i = 0; i < 6; i += 1) s.box(0.35, 0.09, 2.3, -0.87 + i * 0.35, 2.72 - Math.abs(i - 2.5) * 0.1, 0.05, i % 2 ? 0xf8ecd0 : 0xb3202f, { r: 0.02 });
  s.ball(0.16, 0, 2.2, 0.6, 0xffc12e, { glow: 2 });
  out.push(s.done());
  // Karaköy: the fish sandwich boat, beached.
  s = new Shape();
  s.lathe([[0, 0], [0.55, 0.05], [0.92, 0.45], [1, 0.85]], 0, 0.1, 0, 0x1d9fc9, { sz: 1.5, seg: 22 }).ring(0.99, 0.07, 0, 0.95, 0, 0xffd23f, { rx: Math.PI / 2, sy: 1.5, glow: -0.5 });
  s.cyl(0.95, 0.95, 0.08, 0, 0.86, 0, 0x8a5a2b, { sz: 1.45 }).box(1, 0.2, 0.8, 0, 1.05, 0.2, 0x33333f).box(0.9, 0.05, 0.7, 0, 1.18, 0.2, 0xff5a1f, { glow: 1.6 });
  for (const x of [-0.3, 0, 0.3]) s.ball(0.12, x, 1.25, 0.2, 0xcfdbe4, { sz: 2.2, sy: 0.6 });
  for (const x of [-0.75, 0.75]) s.cyl(0.04, 0.04, 2.1, x, 1.9, -0.2, 0xffd23f, { glow: -0.6 });
  s.lathe([[0, 0.7], [0.5, 0.5], [1.05, 0]], 0, 2.7, -0.2, 0xe23b3b, { sz: 1.2, seg: 8 }).ball(0.12, 0, 3.4, -0.2, 0xffd23f, { glow: -1 });
  for (let i = 0; i < 8; i += 1) s.ball(0.07, Math.cos(i * 0.785) * 1.02, 2.66, Math.sin(i * 0.785) * 1.22 - 0.2, 0xfff0b8, { glow: 2.6, seg: 6 });
  out.push(s.done());
  // Balat: the tea stall, with its steaming samovar.
  s = new Shape();
  s.box(1.9, 1, 1.6, 0, 0.5, 0, 0x2b7a6b, { r: 0.06 }).box(2, 0.1, 1.8, 0, 1.05, 0, 0xf6ead2, { r: 0.03 });
  for (let i = 0; i < 4; i += 1) s.box(0.36, 0.6, 0.04, -0.66 + i * 0.44, 0.52, 0.81, i % 2 ? 0xffd23f : 0xf6ead2, { r: 0.02 });
  s.lathe([[0, 0], [0.22, 0], [0.18, 0.1], [0.34, 0.3], [0.36, 0.7], [0.2, 0.9], [0.24, 1], [0, 1.08]], -0.4, 1.1, 0, 0xe0a23a, { glow: -1 }).lathe([[0, 0], [0.16, 0.02], [0.2, 0.16], [0.1, 0.3]], -0.4, 2.15, 0, 0xf2f2f2);
  for (let i = 0; i < 6; i += 1) s.lathe([[0, 0], [0.07, 0], [0.05, 0.1], [0.08, 0.2]], 0.15 + (i % 3) * 0.27, 1.12, i < 3 ? 0.35 : -0.15, 0xd3401f, { glow: 0.7, seg: 9 });
  for (const x of [-0.92, 0.92]) s.cyl(0.05, 0.05, 1.9, x, 2, -0.7, 0x7a4a26).cyl(0.05, 0.05, 1.7, x, 1.9, 0.75, 0x7a4a26);
  for (let i = 0; i < 6; i += 1) s.box(0.35, 0.07, 1.9, -0.87 + i * 0.35, 2.86, 0, i % 2 ? 0x2b7a6b : 0xf6ead2, { rx: 0.1, r: 0.02 });
  cat(s, 0.5, 2.92, 0.1, 0x3a3440, 0.3);
  out.push(s.done());
  // Taksim: a yellow taxi coming the wrong way, which is also traditional.
  s = new Shape();
  s.box(1.8, 0.62, 4, 0, 0.62, 0, 0xffc414, { r: 0.18 }).box(1.56, 0.62, 2.1, 0, 1.16, -0.2, 0xffc414, { r: 0.2 });
  s.box(1.42, 0.42, 0.06, 0, 1.2, 0.86, 0x1a2436, { glow: -0.8, rx: -0.25 }).box(1.42, 0.4, 0.06, 0, 1.2, -1.26, 0x1a2436, { glow: -0.8 });
  for (const x of [-0.79, 0.79]) s.box(0.04, 0.38, 1.7, x, 1.2, -0.2, 0x1a2436, { glow: -0.8 });
  for (let i = 0; i < 10; i += 1) for (const x of [-0.905, 0.905]) s.box(0.02, 0.1, 0.18, x, 0.72 + (i % 2) * 0.1, -1.7 + i * 0.38, 0x14141c, { r: 0 });
  for (const x of [-0.8, 0.8]) for (const z of [-1.25, 1.25]) s.cyl(0.36, 0.36, 0.26, x, 0.36, z, 0x15151c, { rz: Math.PI / 2, seg: 18 }).cyl(0.18, 0.18, 0.28, x, 0.36, z, 0xc9ced8, { rz: Math.PI / 2, glow: -1 });
  for (const x of [-0.6, 0.6]) s.ball(0.17, x, 0.68, 1.98, 0xfff6d0, { sz: 0.4, glow: 3.4 }).box(0.3, 0.12, 0.05, x, 0.72, -2, 0xff2030, { glow: 2 });
  s.box(0.75, 0.24, 0.24, 0, 1.58, -0.2, 0xfff3c0, { glow: 1.3 }).box(1.2, 0.16, 0.06, 0, 0.5, 2.01, 0x22222c);
  out.push(s.done());
  return out;
}

export function crateShape() {
  const s = new Shape();
  s.box(1.16, 1.16, 1.16, 0, 0.6, 0, 0xc98440, { r: 0.04 });
  for (const f of [-0.59, 0.59]) {
    for (const y of [0.1, 1.1]) s.box(1.26, 0.18, 0.08, 0, y, f, 0x8f5423, { r: 0.02 }).box(0.08, 0.18, 1.26, f, y, 0, 0x8f5423, { r: 0.02 });
    for (const x of [-0.54, 0.54]) s.box(0.18, 1.2, 0.08, x, 0.6, f, 0x8f5423, { r: 0.02 }).box(0.08, 1.2, 0.18, f, 0.6, x, 0x8f5423, { r: 0.02 });
    // A plate of biryani stencilled where another game would put a letter.
    s.cyl(0.3, 0.3, 0.05, 0, 0.6, f, 0xfff3dd, { rx: Math.PI / 2, seg: 20, glow: 0.25 }).ball(0.2, 0, 0.62, f, 0xffb31f, { sz: 0.35, glow: 0.7 }).ball(0.05, 0.08, 0.7, f * 1.1, 0xe23b3b, { seg: 6 }).ball(0.05, -0.08, 0.66, f * 1.1, 0x5fbf3f, { seg: 6 });
  }
  s.box(1.24, 0.06, 1.24, 0, 1.19, 0, 0x8f5423, { r: 0.02 });
  return s.done();
}

export function gasShape() {
  // The kitchen gas bottle. Do not kick it.
  const s = new Shape();
  s.cap(0.42, 0.42, 0, 0.66, 0, 0xff3b1f, { seg: 18 }).cyl(0.36, 0.38, 0.12, 0, 0.06, 0, 0x5a0f12).ring(0.2, 0.045, 0, 1.24, 0, 0x5a0f12, { rx: Math.PI / 2 }).cyl(0.06, 0.06, 0.2, 0, 1.2, 0, 0xd8b04a, { glow: -1 });
  for (const f of [-1, 1]) s.cyl(0, 0.24, 0.36, 0, 0.7, f * 0.41, 0xffe14d, { seg: 3, sz: 0.2, glow: 1.2 }).box(0.05, 0.13, 0.05, 0, 0.71, f * 0.47, 0x1c0c0c).box(0.05, 0.04, 0.05, 0, 0.59, f * 0.47, 0x1c0c0c);
  s.ring(0.43, 0.03, 0, 1, 0, 0xffe14d, { rx: Math.PI / 2, glow: 0.8 }).ring(0.43, 0.03, 0, 0.34, 0, 0xffe14d, { rx: Math.PI / 2, glow: 0.8 });
  return s.done();
}

export function plateShape() {
  const s = new Shape();
  s.lathe([[0, 0], [0.2, 0], [0.36, 0.09], [0.38, 0.12]], 0, 0, 0, 0xfff8ea, { glow: 0.15, seg: 18 }).ball(0.26, 0, 0.1, 0, 0xffb82e, { sy: 0.7, glow: 0.55 });
  s.ball(0.08, 0.1, 0.25, 0.05, 0xb5582a, { seg: 7 }).ball(0.07, -0.1, 0.25, -0.05, 0xff7a1f, { seg: 7, glow: 0.4 }).ball(0.05, 0, 0.3, 0.08, 0x59c23a, { seg: 6 });
  return s.done();
}

export function padShape() {
  const s = new Shape();
  s.box(1.8, 0.05, 2.7, 0, 0.03, 0, 0x2a1048, { r: 0.02 });
  for (let i = 0; i < 3; i += 1) for (const x of [-1, 1]) s.box(0.95, 0.05, 0.24, x * 0.38, 0.07, 0.9 - i * 0.8, 0x4dffd2, { ry: x * -0.62, r: 0.02, glow: 2.6 });
  return s.done();
}

/* --- the city ------------------------------------------------------------------------------- */

export const SIGNS = ["DÖNER", "ÇAY", "SİMİT", "BİRYANİ", "BALIK EKMEK", "LOKUM", "HALI", "KAHVE", "NARGİLE", "BAKLAVA", "KEBAP", "MEYHANE", "KAPALIÇARŞI", "HAMAM", "KURUYEMİŞ", "BERBER"];

export function signTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext("2d")!;
  const neon = ["#ff4fa0", "#4df3ff", "#ffd23f", "#8dff5a", "#ff8a3d", "#c08bff"];
  SIGNS.forEach((t, i) => {
    const x = (i % 2) * 512;
    const y = Math.floor(i / 2) * 128;
    g.fillStyle = "#170b26";
    g.fillRect(x, y, 512, 128);
    const col = neon[i % neon.length];
    g.strokeStyle = col;
    g.lineWidth = 6;
    g.strokeRect(x + 10, y + 10, 492, 108);
    g.font = "900 76px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = col;
    g.shadowBlur = 22;
    g.fillStyle = "#fff6e8";
    g.fillText(t, x + 256, y + 70, 450);
    g.shadowBlur = 0;
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function signPlane(i: number, w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  const u0 = (i % 2) * 0.5;
  const v0 = 1 - (Math.floor(i / 2) + 1) / 8;
  for (let k = 0; k < uv.count; k += 1) uv.setXY(k, u0 + uv.getX(k) * 0.5, v0 + uv.getY(k) / 8);
  return g;
}

export const HOUSE = 9.4;

/** One house, facing +z, its front at z = 0. Ottoman timber or Pera stone, by the seed. */
export function houseShape(seed: number): THREE.BufferGeometry {
  const s = new Shape(false);
  const r = rng(seed * 7919 + 13);
  const paint = [0xd9694f, 0x3f8f8a, 0xe0a83e, 0x7a5aa6, 0xc9577d, 0x4f7fc0, 0xd8c6a4, 0x7fa65a][seed % 8];
  const dark = new THREE.Color(paint).multiplyScalar(0.55).getHex();
  const stone = seed % 3 === 2;
  const floors = 3 + (seed % 3);
  const W = HOUSE - 0.35;
  const H = 3.6 + floors * 2.9;
  const lit = () => (r() < 0.62 ? { c: [0xffc56b, 0xffdf9a, 0xff9f4d][Math.floor(r() * 3)], g: 1 + r() * 0.8 } : { c: 0x2a2748, g: -0.6 });

  s.box(W, H, 6, 0, H / 2, -3, paint, { r: 0.05 });
  // The shop on the street.
  s.box(W * 0.9, 2.7, 0.2, 0, 1.45, 0.02, 0x2a1626, { r: 0.02 }).box(W * 0.52, 2, 0.12, -W * 0.14, 1.35, 0.12, 0xffc877, { r: 0.02, glow: 1.2 });
  for (let i = 0; i < 4; i += 1) s.box(0.09, 2.1, 0.14, -W * 0.38 + i * W * 0.17, 1.35, 0.17, dark, { r: 0 });
  s.box(1.3, 2.3, 0.12, W * 0.3, 1.25, 0.12, dark).box(0.9, 0.9, 0.06, W * 0.3, 1.75, 0.2, 0xffd99a, { glow: 0.9 });
  const stripes = 10;
  const a = [0xe23b3b, 0x2b7a6b, 0xff8a3d, 0x3a63c9][seed % 4];
  for (let i = 0; i < stripes; i += 1) s.box((W * 0.92) / stripes, 0.07, 1.5, -W * 0.46 + (i + 0.5) * ((W * 0.92) / stripes), 3, 0.75, i % 2 ? 0xfff4e0 : a, { rx: 0.35, r: 0 });

  for (let f = 0; f < floors; f += 1) {
    const y = 5.2 + f * 2.9;
    s.box(W + 0.12, 0.16, 0.24, 0, y - 1.35, 0.05, stone ? 0xeadfc8 : dark, { r: 0.02 });
    for (const x of [-W * 0.33, W * 0.33]) {
      const l = lit();
      s.box(1.25, 1.8, 0.12, x, y, 0.04, 0xf6ecd8, { r: 0.02 }).box(0.98, 1.52, 0.12, x, y, 0.08, l.c, { r: 0.01, glow: l.g });
      s.box(0.07, 1.52, 0.06, x, y, 0.16, 0xf6ecd8, { r: 0 }).box(0.98, 0.07, 0.06, x, y + 0.2, 0.16, 0xf6ecd8, { r: 0 });
      if (stone) s.cyl(0.66, 0.66, 0.16, x, y + 0.86, 0.04, 0xf6ecd8, { rx: Math.PI / 2, seg: 16 });
      else for (const e of [-0.85, 0.85]) s.box(0.4, 1.7, 0.08, x + e, y, 0.08, dark, { r: 0.01 });
      if (r() < 0.5) {
        s.box(1.3, 0.26, 0.34, x, y - 1, 0.24, 0x8a4a2a, { r: 0.04 });
        for (let k = 0; k < 4; k += 1) s.ball(0.17, x - 0.45 + k * 0.3, y - 0.8, 0.28, k % 2 ? 0xff4f7a : 0x4fa64a, { seg: 6 });
      }
    }
    if (!stone) {
      // The cumba: the bay that leans out to see who is coming.
      s.box(2.5, 2.7, 1.1, 0, y, 0.55, paint, { r: 0.04 }).box(2.62, 0.14, 1.2, 0, y - 1.34, 0.56, dark, { r: 0.02 });
      for (const x of [-0.75, 0, 0.75]) { const l = lit(); s.box(0.56, 1.5, 0.08, x, y + 0.12, 1.11, l.c, { r: 0.01, glow: l.g }).box(0.68, 0.1, 0.1, x, y + 0.12, 1.14, 0xf6ecd8, { r: 0 }); }
      if (f === 0) for (const x of [-1, 1]) s.box(0.16, 1.1, 0.16, x, y - 1.8, 0.45, dark, { rx: -0.75 });
    } else {
      const l = lit();
      s.box(1.5, 2.1, 0.12, 0, y - 0.1, 0.04, 0xf6ecd8, { r: 0.02 }).box(1.2, 1.9, 0.12, 0, y - 0.1, 0.08, l.c, { r: 0.01, glow: l.g });
      s.box(2.3, 0.12, 0.9, 0, y - 1.2, 0.45, 0xeadfc8, { r: 0.02 }).box(2.3, 0.06, 0.06, 0, y - 0.45, 0.86, 0x1d1a28);
      for (let k = 0; k < 8; k += 1) s.box(0.04, 0.75, 0.04, -1.1 + k * 0.314, y - 0.8, 0.86, 0x1d1a28, { r: 0 });
    }
  }
  s.box(W + 0.5, 0.3, 6.5, 0, H + 0.1, -2.8, stone ? 0xeadfc8 : dark, { r: 0.05 });
  s.cyl(0.01, W * 0.72, 2.1, 0, H + 1.25, -3, 0xb5512f, { seg: 4, ry: Math.PI / 4, sz: 0.68 });
  s.box(0.7, 1.5, 0.7, W * 0.3, H + 1.4, -2.4, 0x9a5a42).cyl(0.42, 0.1, 0.16, -W * 0.33, H + 1, -0.8, 0xdedede, { rx: 0.9 });
  return s.done();
}

export const MEDIAN = 26;

/** The strip between two lanes: kerb, lamps, tulips and the management (cats). */
export function medianShape(seed: number): THREE.BufferGeometry {
  const s = new Shape(false);
  const r = rng(seed + 55);
  s.box(1.5, 0.28, MEDIAN, 0, 0.1, 0, 0xa99aa6, { seg: 10, r: 0 });
  for (const x of [-0.72, 0.72]) s.box(0.14, 0.34, MEDIAN, x, 0.12, 0, 0xe0d2c4, { seg: 10, r: 0 });
  for (const z of [-6.5, 6.5]) {
    s.cyl(0.07, 0.11, 4.6, 0, 2.4, z, 0x1c2a33, { glow: -0.3 }).lathe([[0.26, 0], [0.24, 0.2], [0.12, 0.5]], 0, 0.2, z, 0x1c2a33);
    s.box(1.1, 0.07, 0.07, 0, 4.5, z, 0x1c2a33);
    for (const x of [-0.55, 0.55]) s.ball(0.23, x, 4.24, z, 0xffcf85, { glow: 2.6, seg: 12 }).cyl(0.05, 0.2, 0.14, x, 4.5, z, 0x1c2a33);
  }
  for (const z of [-11, 0, 11]) {
    s.box(0.9, 0.5, 2.4, 0, 0.48, z, 0x8f5a3c, { r: 0.06 }).box(0.76, 0.06, 2.2, 0, 0.74, z, 0x3a2018, { r: 0.01 });
    for (let i = 0; i < 9; i += 1) {
      const x = (r() - 0.5) * 0.6;
      const tz = z - 1 + i * 0.25;
      const h = 0.3 + r() * 0.2;
      s.cyl(0.02, 0.02, h, x, 0.77 + h / 2, tz, 0x4fa64a, { seg: 5 }).ball(0.085, x, 0.8 + h, tz, [0xff2e4d, 0xffd23f, 0xff6fb0, 0xffffff][Math.floor(r() * 4)], { sy: 1.45, seg: 7, glow: 0.18 });
    }
  }
  cat(s, 0.25, 0.24, -3.4 + r() * 2, [0xff9a3d, 0x3a3440, 0xf4efe6][seed % 3], 1.2);
  return s.done();
}

/** Lamps strung over one lane. */
export function garlandShape(seed: number): THREE.BufferGeometry {
  const s = new Shape(false);
  const cols = [0xff3d6e, 0x2de2e6, 0xffc12e, 0x9a6cff, 0x4dff9e, 0xff8a3d];
  const y = (x: number) => 6.3 + (x / 4.3) ** 2 * 1.1;
  const N = 14;
  for (let i = 0; i < N; i += 1) {
    const x0 = -4.3 + (8.6 * i) / N;
    const x1 = -4.3 + (8.6 * (i + 1)) / N;
    s.cyl(0.02, 0.02, Math.hypot(x1 - x0, y(x1) - y(x0)) + 0.02, (x0 + x1) / 2, (y(x0) + y(x1)) / 2, 0, 0x140c1c, { rz: Math.atan2(y(x1) - y(x0), x1 - x0) + Math.PI / 2, seg: 4 });
  }
  for (let i = 0; i < 7; i += 1) {
    const x = -3.6 + i * 1.2;
    const big = (i + seed) % 2 === 0;
    const ly = y(x) - (big ? 0.55 : 0.3);
    s.ball(big ? 0.27 : 0.13, x, ly, 0, cols[(i + seed) % cols.length], { glow: 1.9, seg: big ? 12 : 8 });
    if (big) s.ring(0.27, 0.022, x, ly, 0, 0xffe39a, { glow: -1 }).cyl(0.07, 0.17, 0.14, x, ly + 0.28, 0, 0xc99a3a, { glow: -1 }).cyl(0.02, 0.05, 0.14, x, ly - 0.32, 0, 0xc99a3a, { glow: -1 });
  }
  return s.done();
}

/** A gate of the old bazaar, one lane wide. */
/** The gate to the next quarter, as wide as the road is. */
export function gateShape(road = 7.2): THREE.BufferGeometry {
  const half = road / 2 + 0.45;
  const rise = 2.3 + (road - 7.2) * 0.12;
  const s = new Shape(false);
  const st = 0xd9c39a;
  for (const x of [-half, half]) {
    s.box(1.2, 6.4, 2, x, 3.2, 0, st, { r: 0.06 }).box(1.4, 0.4, 2.2, x, 0.3, 0, 0xb59a6c).box(1.4, 0.3, 2.2, x, 5.2, 0, 0xf0dfb8);
    for (let i = 0; i < 4; i += 1) s.box(0.7, 0.7, 0.06, x, 1.4 + i * 0.85, 1.01, i % 2 ? 0x1c7fb0 : 0x18a59a, { r: 0.02, glow: 0.15 }).ball(0.16, x, 1.4 + i * 0.85, 1.04, 0xfff3dd, { sz: 0.3, seg: 8 });
  }
  const n = Math.round(half * 3.8);
  for (let i = 0; i < n; i += 1) {
    const a = ((i + 0.5) / n) * Math.PI;
    s.box(0.95, 1.15, 2, Math.cos(a) * (half - 0.2), 5.3 + Math.sin(a) * rise, 0, i % 2 ? 0xb3402f : 0xf0dfb8, { rz: a - Math.PI / 2, r: 0.04 });
  }
  const top = 6.6 + rise;
  s.box(half * 2 + 1.3, 1.7, 1.8, 0, top, 0, st, { r: 0.06 }).box(half * 2 + 1.6, 0.3, 2.1, 0, top + 0.9, 0, 0xf0dfb8);
  for (let x = -half - 0.35; x < half + 0.4; x += 1.1) s.box(0.6, 0.6, 1.9, x, top + 1.3, 0, st, { r: 0.05 });
  for (const x of [-2.4, 2.4]) s.ball(0.3, x, 6.1, 1, 0xffc12e, { glow: 2.4 });
  return s.done();
}

/** Far away and always ahead: domes, minarets, the tower and the bridge. */
export function skylineShape(): THREE.BufferGeometry {
  const s = new Shape(false);
  const dim = 0x3a1f55;
  const mid = 0x4a2763;
  const mosque = (x: number, z: number, k: number) => {
    const b = (w: number, h: number, dx: number, y: number) => s.box(w * k, h * k, w * k * 0.7, x + dx * k, y * k, z, mid, { r: 0 });
    b(46, 14, 0, 7);
    b(30, 8, 0, 17);
    s.ball(15 * k, x, 20 * k, z, mid, { sy: 0.85, seg: 24 });
    for (const d of [-17, 17]) s.ball(8 * k, x + d * k, 13 * k, z + 2, dim, { sy: 0.85 });
    for (const d of [-8, 8]) s.ball(6 * k, x + d * k, 17 * k, z + 6 * k, dim, { sy: 0.8 });
    s.cyl(0.1 * k, 0.3 * k, 5 * k, x, 35 * k, z, 0xffd23f, { glow: 1.4 });
    for (let i = 0; i < 9; i += 1) s.box(2 * k, 4 * k, 0.4, x + (i - 4) * 4.6 * k, 7 * k, z + 16.3 * k, 0xffb45a, { r: 0, glow: 1.3 });
    for (let i = 0; i < 9; i += 1) s.box(1 * k, 2 * k, 0.4, x + (i - 4) * 2.7 * k, 18 * k, z + 10.7 * k, 0xffb45a, { r: 0, glow: 1.6 });
    for (const d of [-36, -27, 27, 36]) {
      const h = Math.abs(d) > 30 ? 44 : 50;
      s.cyl(1.2 * k, 1.7 * k, h * k, x + d * k, (h / 2) * k, z, mid, { seg: 10 }).cyl(0, 1.5 * k, 9 * k, x + d * k, (h + 4.5) * k, z, dim, { seg: 10 });
      for (const f of [0.55, 0.78]) s.cyl(2.3 * k, 1.6 * k, 1.4 * k, x + d * k, h * f * k, z, 0xffc56b, { seg: 10, glow: 1.2 });
    }
  };
  mosque(0, 0, 1);
  mosque(-92, 25, 0.55);
  // The Genoese tower.
  s.cyl(6, 7, 34, 74, 17, 12, 0x553066, { seg: 18 }).cyl(7.2, 6, 3, 74, 34, 12, mid, { seg: 18 }).cyl(5, 5, 5, 74, 38, 12, 0x553066, { seg: 18 }).cyl(0, 7, 13, 74, 47, 12, dim, { seg: 18 });
  for (let i = 0; i < 9; i += 1) s.box(1.2, 2.4, 0.5, 74 + Math.sin((i - 4) * 0.33) * 5.2, 38, 12 + Math.cos((i - 4) * 0.33) * 5.2, 0xffc56b, { r: 0, glow: 1.8 });
  // The bridge, lit red.
  for (const x of [120, 215]) s.box(3, 50, 3, x, 25, -20, mid, { r: 0 }).box(9, 2, 3, x, 46, -20, mid, { r: 0 });
  s.box(260, 1.4, 5, 165, 15, -20, mid, { r: 0 });
  for (let i = 0; i < 36; i += 1) {
    const t = i / 35;
    s.ball(0.7, 120 + t * 95, 18 + (2 * t - 1) ** 2 * 31, -20, 0xff4a5e, { glow: 3, seg: 6 });
  }
  // Roofs in between.
  const r = rng(77);
  for (let i = 0; i < 70; i += 1) {
    const x = -190 + i * 5.6;
    const h = 5 + r() * 12;
    s.box(6, h, 6, x, h / 2, 24 + r() * 8, r() < 0.5 ? dim : 0x432258, { r: 0 });
    if (r() < 0.8) s.box(0.9, 1.1, 0.3, x + r() * 3 - 1.5, h * 0.6, 35, 0xffc56b, { r: 0, glow: 1.4 });
  }
  return s.done();
}

/* --- cobbles -------------------------------------------------------------------------------- */

export function cobbles(size = 1024): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const make = () => {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    return c;
  };
  const col = make();
  const hgt = make();
  const cg = col.getContext("2d")!;
  const hg = hgt.getContext("2d")!;
  cg.fillStyle = "#4d4350";
  cg.fillRect(0, 0, size, size);
  hg.fillStyle = "#000";
  hg.fillRect(0, 0, size, size);
  const r = rng(4242);
  const rows = 16;
  const cols = 14;
  const h = size / rows;
  const w = size / cols;
  for (let y = 0; y < rows; y += 1) {
    for (let x = -1; x <= cols; x += 1) {
      const ox = (y % 2) * w * 0.5;
      // The wrap: the stone that leaves on the right comes back on the left.
      const key = ((x + cols) % cols) + y * cols;
      const q = rng(key * 31 + 7);
      const l = 148 + q() * 62;
      const warm = q() * 16;
      // Paler stones mark where one track ends and the next begins.
      const u = ((x + 0.5) * w + ox) / size;
      const mark = Math.min(Math.abs(u - 0.351), Math.abs(u - 0.649)) < 0.036 ? 34 : 0;
      const px = x * w + ox + 3;
      const py = y * h + 3;
      const pw = w - 6 - q() * 4;
      const ph = h - 6 - q() * 4;
      cg.fillStyle = `rgb(${l + warm + mark},${l + mark},${l + 8 - warm + mark * 0.6})`;
      cg.beginPath();
      cg.roundRect(px, py, pw, ph, 12);
      cg.fill();
      const g = hg.createRadialGradient(px + pw / 2, py + ph / 2, 2, px + pw / 2, py + ph / 2, pw * 0.72);
      g.addColorStop(0, "#fff");
      g.addColorStop(0.6, "#d8d8d8");
      g.addColorStop(1, "#555");
      hg.fillStyle = g;
      hg.beginPath();
      hg.roundRect(px, py, pw, ph, 12);
      hg.fill();
    }
  }
  for (let i = 0; i < 5000; i += 1) {
    cg.fillStyle = r() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(20,0,30,.07)";
    cg.fillRect(r() * size, r() * size, 3 + r() * 5, 3 + r() * 5);
  }
  const src = hg.getImageData(0, 0, size, size).data;
  const nor = make();
  const rgh = make();
  const ng = nor.getContext("2d")!;
  const rg = rgh.getContext("2d")!;
  const nd = ng.createImageData(size, size);
  const rd = rg.createImageData(size, size);
  const at = (x: number, y: number) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (at(x - 2, y) - at(x + 2, y)) * 1.5;
      const dy = (at(x, y - 2) - at(x, y + 2)) * 1.5;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      nd.data.set([(dx / len) * 127 + 128, (-dy / len) * 127 + 128, (1 / len) * 127 + 128, 255], i);
      // Worn tops shine after rain; the gaps don't.
      const wet = 205 - at(x, y) * 105;
      rd.data.set([wet, wet, wet, 255], i);
    }
  }
  ng.putImageData(nd, 0, 0);
  rg.putImageData(rd, 0, 0);
  const tex = (c: HTMLCanvasElement, srgb = false) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(col, true), normal: tex(nor), rough: tex(rgh) };
}
