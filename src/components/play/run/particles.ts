import * as THREE from "three";
import { U } from "./gfx";

const MAX = 700;

export type Puff = {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  size: number; grow?: number; life: number;
  color: number; alpha?: number; gravity?: number; drag?: number;
  /** Adds light instead of covering it: sparks and fire rather than smoke. */
  add?: boolean;
};

/** Smoke, sparks, rice and broken glass, in one draw. */
export class Particles {
  points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 4);
  private look = new Float32Array(MAX * 2);
  private live: (Required<Puff> & { t: number })[] = [];
  private c = new THREE.Color();

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("tint", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("look", new THREE.BufferAttribute(this.look, 2).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: { ...U, uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `uniform float uBendX, uBendY, uScale; attribute vec4 tint; attribute vec2 look; varying vec4 vTint; varying float vAdd;
        void main() { vTint = tint; vAdd = look.y; vec4 p = modelViewMatrix * vec4(position, 1.0); float b = p.z * p.z; p.y -= b * uBendY; p.x += b * uBendX;
          gl_Position = projectionMatrix * p; gl_PointSize = min(look.x * uScale / max(0.6, -p.z), 420.0); }`,
      fragmentShader: `varying vec4 vTint; varying float vAdd;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, vAdd > 0.5 ? 0.0 : 0.25, d) * vTint.a; if (a < 0.004) discard;
          gl_FragColor = vec4(vTint.rgb * a, vAdd > 0.5 ? a * 0.1 : a);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  resize(height: number, fov: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = height / (2 * Math.tan((fov * Math.PI) / 360));
  }

  emit(p: Puff) {
    if (this.live.length >= MAX) this.live.shift();
    this.live.push({ vx: 0, vy: 0, vz: 0, grow: 0, alpha: 1, gravity: 0, drag: 0, add: false, ...p, t: 0 });
  }

  /** A burst in every direction. */
  burst(x: number, y: number, z: number, n: number, colors: number[], power: number, o: Partial<Puff> = {}) {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * 6.283;
      const u = Math.random();
      this.emit({
        x, y, z,
        vx: Math.cos(a) * power * u, vz: Math.sin(a) * power * u, vy: power * (0.35 + Math.random() * 0.8),
        size: 0.14 + Math.random() * 0.14, life: 0.5 + Math.random() * 0.5, gravity: 14,
        color: colors[i % colors.length], ...o,
      });
    }
  }

  smoke(x: number, y: number, z: number, n: number, colors: number[], spread: number, o: Partial<Puff> = {}) {
    for (let i = 0; i < n; i += 1) {
      this.emit({
        x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread * 0.6, z: z + (Math.random() - 0.5) * spread,
        vx: (Math.random() - 0.5) * 1.2, vy: 0.5 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 1.2,
        size: 0.7 + Math.random() * 0.6, grow: 1.3, life: 0.9 + Math.random() * 0.7, alpha: 0.45, drag: 1.5,
        color: colors[i % colors.length], ...o,
      });
    }
  }

  update(dt: number) {
    let n = 0;
    this.live = this.live.filter((p) => (p.t += dt) < p.life);
    for (const p of this.live) {
      p.vy -= p.gravity * dt;
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k; p.vy *= k; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.04 && p.gravity) { p.y = 0.04; p.vy *= -0.35; }
      const f = p.t / p.life;
      this.pos.set([p.x, p.y, p.z], n * 3);
      this.c.set(p.color);
      this.col.set([this.c.r, this.c.g, this.c.b, p.alpha * Math.min(1, f * 12) * (1 - f)], n * 4);
      this.look.set([p.size + p.grow * p.t, p.add ? 1 : 0], n * 2);
      n += 1;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const a of ["position", "tint", "look"]) g.attributes[a].needsUpdate = true;
  }
}
