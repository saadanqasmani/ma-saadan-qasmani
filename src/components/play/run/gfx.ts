import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/*
 * The drawing kit: one bend that every material shares, and a builder that
 * packs a whole model into a single geometry, so a taxi or a shopfront with
 * forty parts costs the phone one draw.
 */

export const U = {
  uBendX: { value: 0 },
  uBendY: { value: 0.00034 },
  uNight: { value: 0 },
  uTime: { value: 0 },
};

type Shader = Parameters<THREE.Material["onBeforeCompile"]>[0];

/** Curves the street away from the camera, over the hill and round the corner. */
export function bend<M extends THREE.Material>(mat: M, key = "bend", patch?: (s: Shader) => void): M {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader =
      "uniform float uBendX; uniform float uBendY; uniform float uTime; uniform float uNight;\n" +
      s.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        { float bz = mvPosition.z * mvPosition.z; mvPosition.y -= bz * uBendY; mvPosition.x += bz * uBendX; gl_Position = projectionMatrix * mvPosition; }`,
      );
    s.fragmentShader = "uniform float uTime; uniform float uNight;\n" + s.fragmentShader;
    patch?.(s);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Vertex-coloured and lit, with a glow channel that wakes up after dark. */
export function worldMaterial(): THREE.MeshLambertMaterial {
  return bend(new THREE.MeshLambertMaterial({ vertexColors: true }), "world", glowPatch);
}

export function glowPatch(s: Shader) {
  s.vertexShader = "attribute float glow; varying float vGlow;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vGlow = glow;");
  s.fragmentShader =
    "varying float vGlow;\n" +
    s.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vGlow * (0.35 + 1.15 * uNight);",
    );
}

/** Three hard steps of light and a warm rim: the cartoon look for the runners. */
export function toonMaterial(): THREE.MeshToonMaterial {
  const steps = new THREE.DataTexture(new Uint8Array([120, 190, 255, 255]), 4, 1, THREE.RedFormat);
  steps.minFilter = steps.magFilter = THREE.NearestFilter;
  steps.needsUpdate = true;
  return bend(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps }), "toon", (s) => {
    glowPatch(s);
    s.fragmentShader = s.fragmentShader.replace(
      "#include <opaque_fragment>",
      `float rim = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.6);
      outgoingLight += diffuseColor.rgb * 0.16 + mix(vec3(1.0, 0.62, 0.32), vec3(0.45, 0.55, 1.0), uNight) * rim * 0.75;
      #include <opaque_fragment>`,
    );
  });
}

/** A shell pushed out along the normals and drawn inside out: an ink line. */
export function inkMaterial(width = 0.022): THREE.MeshBasicMaterial {
  return bend(new THREE.MeshBasicMaterial({ color: 0x12051f, side: THREE.BackSide }), `ink${width}`, (s) => {
    s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", `vec3 transformed = position + normalize(normal) * ${width.toFixed(4)};`);
  });
}

export type V3 = [number, number, number];
type Opts = { r?: V3; s?: V3; glow?: number; shade?: number };

const tmp = new THREE.Color();

export class Builder {
  private parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, at: V3 = [0, 0, 0], o: Opts = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r ?? [0, 0, 0]))),
      new THREE.Vector3(...(o.s ?? [1, 1, 1])),
    );
    g.applyMatrix4(m);
    g.computeBoundingBox();
    const box = g.boundingBox!;
    const span = Math.max(0.001, box.max.y - box.min.y);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const glow = new Float32Array(n).fill(o.glow ?? 0);
    const shade = o.glow ? 1 : (o.shade ?? 0.78);
    tmp.set(color);
    for (let i = 0; i < n; i += 1) {
      const k = shade + (1 - shade) * Math.min(1, ((g.attributes.position.getY(i) - box.min.y) / span) * 1.3);
      col[i * 3] = tmp.r * k;
      col[i * 3 + 1] = tmp.g * k;
      col[i * 3 + 2] = tmp.b * k;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("glow", new THREE.BufferAttribute(glow, 1));
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, at: V3, o?: Opts) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, at, o);
  }
  cyl(r1: number, r2: number, h: number, color: THREE.ColorRepresentation, at: V3, o?: Opts & { seg?: number }) {
    return this.add(new THREE.CylinderGeometry(r1, r2, h, o?.seg ?? 12), color, at, o);
  }
  ball(r: number, color: THREE.ColorRepresentation, at: V3, o?: Opts & { seg?: number }) {
    const seg = o?.seg ?? 12;
    return this.add(new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))), color, at, o);
  }
  dome(r: number, color: THREE.ColorRepresentation, at: V3, o?: Opts) {
    return this.add(new THREE.SphereGeometry(r, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), color, at, o);
  }
  rock(r: number, color: THREE.ColorRepresentation, at: V3, o?: Opts) {
    return this.add(new THREE.IcosahedronGeometry(r, 1), color, at, o);
  }
  bead(r: number, color: THREE.ColorRepresentation, at: V3, o?: Opts) {
    return this.add(new THREE.IcosahedronGeometry(r, 0), color, at, o);
  }
  pill(r: number, len: number, color: THREE.ColorRepresentation, at: V3, o?: Opts) {
    return this.add(new THREE.CapsuleGeometry(r, len, 4, 10), color, at, o);
  }
  ring(r: number, t: number, color: THREE.ColorRepresentation, at: V3, o?: Opts & { arc?: number; seg?: number }) {
    return this.add(new THREE.TorusGeometry(r, t, 7, o?.seg ?? 16, o?.arc ?? Math.PI * 2), color, at, o);
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    g.computeBoundingSphere();
    return g;
  }
}

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d")!);
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let soft: THREE.CanvasTexture | null = null;
/** A soft round glow, for halos and blob shadows. */
export function softDot(): THREE.CanvasTexture {
  soft ??= canvasTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.42)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  return soft;
}

/** Frees everything under a node. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture && v !== soft) v.dispose();
      mat.dispose();
    }
  });
}
