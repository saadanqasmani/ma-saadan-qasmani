import * as THREE from "three";
import type { Look } from "@/lib/play/race/cast";
import { bend } from "./models";

/*
 * What comes off a person: Jakho's purple fire, Mujahid's green gas,
 * Lilichka's stars. Each is one draw call of little squares that find their
 * own way from a clock, so it costs the same standing still or at full speed.
 */

type Kind = "fire" | "gas" | "glitter";

const VERT = `
  attribute vec4 seed;
  uniform float t, trail, tall; uniform vec2 uBend;
  varying vec2 vP; varying float vA; varying float vS;
  void main(){
    float a = seed.y * 6.2832, life, r, y, w, h, spin = 0.;
    #ifdef FIRE
      life = fract(t * (.75 + .5 * seed.w) + seed.x);
      float part = seed.z;
      r = mix(.4, .3, smoothstep(.6, .8, part)) * (1. + .25 * life);
      y = part * tall * .97 + life * .62;
      w = .3 * (1. - life * .55); h = .62 + .3 * seed.w;
      a += sin(t * 3. + seed.x * 20.) * .12;
      vA = sin(3.1416 * life) * .85;
    #endif
    #ifdef GAS
      life = fract(t * (.2 + .12 * seed.w) + seed.x);
      r = .4 + .4 * life + .12 * seed.w; a += t * .55;
      y = .05 + seed.z * tall * .85 + life * .75;
      w = h = .5 + .75 * life; spin = seed.x * 6. + t * .5;
      vA = sin(3.1416 * life) * .8;
    #endif
    #ifdef GLITTER
      life = fract(t * (.3 + .3 * seed.w) + seed.x);
      r = .42 + .62 * seed.w; a += t * .7;
      y = .1 + seed.z * tall * 1.08 + .25 * sin(life * 3.1416);
      float big = step(.72, fract(seed.x * 7.3));
      w = h = mix(.07 + .1 * seed.w, .1 + .1 * seed.w, big); spin = t * (big > .5 ? 1.4 : 0.) + seed.x * 6.;
      vS = big; vA = pow(sin(3.1416 * life), .6) * (.55 + .45 * sin(t * 9. + seed.x * 60.));
    #endif
    #ifndef GLITTER
      vS = seed.w;
    #endif
    vec3 o = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;
    vec4 mid = viewMatrix * vec4(o, 1.);
    vec4 mv = viewMatrix * vec4(o + vec3(cos(a) * r, y, sin(a) * r * .8 + trail * life), 1.);
    // Whatever drifts between you and them thins out: around her, not over her.
    float over = smoothstep(-.15, .35, mv.z - mid.z) * (1. - smoothstep(.25, .75, abs(mv.x - mid.x)));
    #ifndef GLITTER
      vA *= 1. - .82 * over;
    #endif
    float c = cos(spin), s = sin(spin);
    vP = position.xy * 2.;
    mv.xy += mat2(c, s, -s, c) * (position.xy * vec2(w, h));
    float z2 = mv.z * mv.z; mv.x += z2 * uBend.x; mv.y -= z2 * uBend.y;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = `
  uniform vec3 c1, c2; uniform float t;
  varying vec2 vP; varying float vA; varying float vS;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  void main(){
    float r = length(vP), a = 0.; vec3 c = c1;
    #ifdef FIRE
      // A tongue: round at the foot, licking to a point.
      float up = vP.y * .5 + .5; float x = vP.x + sin(up * 5. - t * 9. + vS * 20.) * .28 * up;
      a = smoothstep(1., .1, abs(x) / max(.02, (1. - up) * sqrt(up + .02) * 1.9)) * smoothstep(0., .15, up);
      c = mix(c2, c1, smoothstep(.1, .6, up));
    #endif
    #ifdef GAS
      vec2 q = vP * 1.7 + vS * 40.; float f = n(q + t * .25) * .55 + n(q * 2.3 - t * .3) * .3 + n(q * 5.) * .15;
      a = smoothstep(.28, .75, f + .42 - r * .62) * smoothstep(1., .6, r); c = mix(c1 * .55, c2, f);
    #endif
    #ifdef GLITTER
      vec2 d = abs(vP);
      if (vS > .5) {
        // Five points with straight sides.
        float q = abs(fract(atan(vP.x, vP.y) / 1.25664 + .5) - .5) * 1.25664;
        a = smoothstep(.05, 0., r - .9 * .25 / (.25 * cos(q) + .656 * sin(q))); c = mix(c2, c1, smoothstep(.0, .45, r));
      } else { a = exp(-min(d.x, d.y) * 14.) * smoothstep(1., 0., r) + exp(-r * 9.); c = mix(c1, c2, .6); }
    #endif
    gl_FragColor = vec4(c, clamp(a, 0., 1.) * vA);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export type Vibe = { group: THREE.Group; tick: (time: number, trail: number, tall: number) => void; dispose: () => void };

function cloud(kind: Kind, n: number, c1: THREE.Color, c2: THREE.Color) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute("position", quad.attributes.position);
  const seed = new Float32Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    // Golden steps in four directions: spread out, never in rows.
    seed.set([(i * 0.61803) % 1, (i * 0.7549 + 0.1) % 1, (i * 0.5698 + 0.3) % 1, (i * 0.8191 + 0.7) % 1], i * 4);
  }
  geo.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    defines: { [kind.toUpperCase()]: 1 }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    blending: kind === "fire" ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { t: { value: 0 }, trail: { value: 0 }, tall: { value: 2 }, uBend: bend, c1: { value: c1 }, c2: { value: c2 } },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, mat, dispose: () => { geo.dispose(); quad.dispose(); mat.dispose(); } };
}

const bright = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k);

export function makeVibe(look: Pick<Look, "aura" | "gas" | "glamour">): Vibe | null {
  const parts: ReturnType<typeof cloud>[] = [];
  if (look.aura) parts.push(cloud("fire", 80, bright(look.aura, 0.55), bright(0xb070ff, 0.5)));
  if (look.gas) parts.push(cloud("gas", 48, bright(look.gas, 0.8), bright(0x9dff3a, 1)));
  if (look.glamour) parts.push(cloud("glitter", 110, bright(0xffb52e, 1.5), bright(0xfff0c0, 2)));
  if (!parts.length) return null;
  const group = new THREE.Group();
  parts.forEach((p) => group.add(p.mesh));
  return {
    group,
    tick(time, trail, tall) {
      for (const p of parts) {
        p.mat.uniforms.t.value = time;
        p.mat.uniforms.trail.value = trail;
        p.mat.uniforms.tall.value = tall;
      }
    },
    dispose: () => parts.forEach((p) => p.dispose()),
  };
}

/** The light that clings to the outline: the same body again, a little larger, seen from inside. */
export function glowShell(body: THREE.Object3D, color: number): { shells: THREE.Object3D[]; dispose(): void } {
  const shells: THREE.Object3D[] = [];
  const mats = [[0.016, 1.1, 0.7], [0.045, 0.7, 0.35]].map(([out, k, opacity]) => {
    const m = new THREE.MeshBasicMaterial({ color: bright(color, k), transparent: true, opacity, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    m.onBeforeCompile = (s) => {
      s.uniforms.uBend = bend;
      s.vertexShader = "uniform vec2 uBend;\n" + s.vertexShader
        .replace("#include <begin_vertex>", `#include <begin_vertex>\ntransformed += normalize(normal) * ${out.toFixed(3)};`)
        .replace("#include <project_vertex>", "#include <project_vertex>\nfloat bz = mvPosition.z * mvPosition.z; mvPosition.x += bz * uBend.x; mvPosition.y -= bz * uBend.y; gl_Position = projectionMatrix * mvPosition;");
    };
    m.customProgramCacheKey = () => `shell${out}`;
    return m;
  });
  const found: THREE.SkinnedMesh[] = [];
  body.traverse((o) => {
    // Cords and zips are too small to glow without turning into streaks.
    if (o instanceof THREE.SkinnedMesh && o.geometry.attributes.position.count > 900 && !["skin", "hair", "eyes", "brows", "lashes", "teeth"].includes((o.material as THREE.Material).name)) found.push(o);
  });
  for (const o of found) for (const m of mats) {
    const s = new THREE.SkinnedMesh(o.geometry, m);
    s.bind(o.skeleton, o.bindMatrix);
    s.position.copy(o.position); s.quaternion.copy(o.quaternion); s.scale.copy(o.scale);
    s.frustumCulled = false;
    s.renderOrder = 3;
    o.parent!.add(s);
    shells.push(s);
  }
  return { shells, dispose: () => mats.forEach((m) => m.dispose()) };
}
