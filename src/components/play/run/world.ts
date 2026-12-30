import * as THREE from "three";
import { LANE_W, rng } from "@/lib/play/run";
import { Builder, U, bend, canvasTexture, softDot, worldMaterial, type V3 } from "./gfx";
import { catInto } from "./models";

/*
 * Istanbul, from sunset into the night.
 *
 * Six stretches of street, sixty metres each, laid end to end and reused as
 * the runners pass: İstiklal, Galata, the Bazaar, the shore, the aqueduct and
 * the mosque square. Drawn entirely in code; there is not one image file.
 */

export const CHUNK = 60;
const VIEW = 5;
const HALF = (LANE_W * 5) / 2;
const WALL = HALF + 3.4;

const SIGNS = ["LOKANTA", "BAKLAVA", "ÇAY EVİ", "KİTAP", "HALI", "BÖREK", "ECZANE", "LOKUM"];
const FACADES: { wall: string; trim: string; shade: string; awning: string; wood?: boolean }[] = [
  { wall: "#e9c9a0", trim: "#fff3dc", shade: "#b98a5c", awning: "#c4161c" },
  { wall: "#d8765a", trim: "#ffe3c2", shade: "#9a4630", awning: "#1f7f8c" },
  { wall: "#8fb7b0", trim: "#f4f6ea", shade: "#52807a", awning: "#e9a23b" },
  { wall: "#b5563f", trim: "#f2d3a8", shade: "#74301f", awning: "#2f5d3a", wood: true },
  { wall: "#efe0c4", trim: "#ffffff", shade: "#b7a27e", awning: "#7a1f46" },
  { wall: "#6f8fb5", trim: "#eef3fa", shade: "#40597a", awning: "#d8432a", wood: true },
  { wall: "#e3a7a0", trim: "#fff0e6", shade: "#a8655f", awning: "#2f6fb0" },
  { wall: "#d9b45a", trim: "#fff6da", shade: "#9a7426", awning: "#5b2a7a" },
];

const CW = 512;
const CH = 1024;

/** Eight housefronts on one sheet, and a second sheet of which windows are lit. */
function drawFacades(lit: boolean) {
  return canvasTexture(CW * 4, CH * 2, (c) => {
    const rand = rng(77);
    c.fillStyle = "#000";
    c.fillRect(0, 0, CW * 4, CH * 2);
    FACADES.forEach((f, i) => {
      c.save();
      c.translate((i % 4) * CW, Math.floor(i / 4) * CH);
      c.beginPath();
      c.rect(0, 0, CW, CH);
      c.clip();
      const paint = (color: string, x: number, y: number, w: number, h: number) => {
        if (lit) return;
        c.fillStyle = color;
        c.fillRect(x, y, w, h);
      };
      paint(f.wall, 0, 0, CW, CH);
      if (!lit) {
        // Weather: streaks down from every ledge, and boards on the wooden ones.
        for (let k = 0; k < 90; k += 1) {
          c.fillStyle = k % 2 ? "rgba(60,30,20,0.05)" : "rgba(255,245,220,0.06)";
          c.fillRect(rand() * CW, rand() * CH * 0.7, 3 + rand() * 26, 60 + rand() * 240);
        }
        if (f.wood) for (let y = 0; y < CH; y += 15) {
          c.fillStyle = "rgba(30,10,10,0.2)";
          c.fillRect(0, y, CW, 2.5);
        }
      }
      const floors = 4;
      const top = 54;
      const shop = 226;
      const fh = (CH - top - shop) / floors;
      paint(f.trim, 0, 0, CW, 30);
      paint(f.shade, 0, 30, CW, 10);
      for (let x = 6; x < CW; x += 26) paint(f.shade, x, 40, 12, 14);
      const cols = 3 + (i % 2);
      for (let fl = 0; fl < floors; fl += 1) {
        const y = top + fl * fh;
        paint(f.shade, 0, y + fh - 9, CW, 9);
        paint(f.trim, 0, y + fh - 17, CW, 9);
        for (let k = 0; k < cols; k += 1) {
          const w = cols === 3 ? 84 : 64;
          const x = ((k + 0.5) * CW) / cols - w / 2;
          const h = fh - 62;
          const wy = y + 30;
          const arch = (i + fl) % 3 === 0;
          const win = () => {
            c.beginPath();
            if (arch) {
              c.moveTo(x, wy + h);
              c.lineTo(x, wy + w / 2);
              c.arc(x + w / 2, wy + w / 2, w / 2, Math.PI, 0);
              c.lineTo(x + w, wy + h);
            } else c.rect(x, wy, w, h);
            c.closePath();
          };
          const on = rand() < 0.55;
          const warm = ["#ffd98a", "#ffc05c", "#ffe9b8", "#ffb070"][Math.floor(rand() * 4)];
          if (lit) {
            if (on) {
              const g = c.createLinearGradient(0, wy, 0, wy + h);
              g.addColorStop(0, warm);
              g.addColorStop(1, "#a85a20");
              c.fillStyle = g;
              win();
              c.fill();
            }
          } else {
            c.strokeStyle = f.trim;
            c.lineWidth = 17;
            win();
            c.stroke();
            const g = c.createLinearGradient(x, wy, x + w, wy + h);
            g.addColorStop(0, "#33475e");
            g.addColorStop(0.5, "#ffb27a");
            g.addColorStop(0.55, "#5c5270");
            g.addColorStop(1, "#22283c");
            c.fillStyle = g;
            c.fill();
            paint("rgba(255,255,255,0.35)", x + 4, wy + h * 0.55, w - 8, 4);
          }
          c.fillStyle = lit ? "#000" : f.trim;
          c.fillRect(x + w / 2 - 3, wy, 6, h);
          c.fillRect(x, wy + h * 0.36, w, 6);
          if (!lit && !arch && (i + k) % 2 === 0) {
            for (const sx of [x - 33, x + w + 7]) {
              paint(f.awning, sx, wy - 2, 26, h + 4);
              for (let s = 0; s < h; s += 11) paint("rgba(0,0,0,0.25)", sx + 3, wy + s, 20, 3);
            }
          }
          paint(f.trim, x - 14, wy + h + 4, w + 28, 11);
          if (!lit && (fl + k + i) % 3 === 1) {
            // A window box, geraniums.
            paint("#7d4a2a", x - 6, wy + h - 14, w + 12, 18);
            for (let g = 0; g < 14; g += 1) {
              c.fillStyle = ["#e8302a", "#3c9a45", "#ff5e8e", "#2f7d38"][g % 4];
              c.beginPath();
              c.arc(x - 4 + (g / 13) * (w + 8), wy + h - 17 - (g % 3) * 4, 7, 0, 7);
              c.fill();
            }
          }
        }
      }
      // The shop at street level.
      const sy = CH - shop;
      paint("#2a1c22", 0, sy, CW, shop);
      paint(f.awning, 0, sy, CW, 58);
      paint("rgba(255,255,255,0.18)", 0, sy, CW, 6);
      c.fillStyle = lit ? "#ffdf9a" : "#fff6dc";
      c.font = "900 44px Bungee, Rubik, Georgia, serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(SIGNS[i], CW / 2, sy + 32, CW - 60);
      for (const [x, w] of [[18, 190], [304, 190]] as const) {
        const g = c.createLinearGradient(0, sy + 70, 0, CH);
        g.addColorStop(0, "#fff0c0");
        g.addColorStop(1, lit ? "#b8621c" : "#d98a3a");
        c.fillStyle = g;
        c.fillRect(x, sy + 72, w, 120);
        for (let r = 0; r < 3; r += 1) for (let k = 0; k < 7; k += 1) {
          c.fillStyle = lit ? "rgba(60,20,10,0.55)" : ["#c4161c", "#8a4b22", "#e9a23b", "#3c7a45", "#1f7fc4"][(k + r * 2 + i) % 5];
          c.beginPath();
          c.arc(x + 18 + k * 26, sy + 104 + r * 36, 11, 0, 7);
          c.fill();
        }
      }
      c.fillStyle = lit ? "#8a4a18" : "#5b3018";
      c.fillRect(224, sy + 72, 64, 154);
      c.fillStyle = "#ffdf9a";
      c.fillRect(234, sy + 84, 44, 62);
      c.restore();
    });
  });
}

/** The road, all five lanes of it, each one paved like somewhere else. */
function drawRoad() {
  const W = 2048;
  const H = 1024;
  const px = W / (HALF * 2);
  return canvasTexture(W, H, (c) => {
    const rand = rng(5);
    const lw = LANE_W * px;
    const base = ["#8d8178", "#a98d6d", "#8f8a86", "#56525c", "#b0906a"];
    for (let l = 0; l < 5; l += 1) {
      c.save();
      c.beginPath();
      c.rect(l * lw, 0, lw, H);
      c.clip();
      c.fillStyle = base[l];
      c.fillRect(l * lw, 0, lw, H);
      if (l === 3) {
        // Asphalt, with old repairs.
        for (let i = 0; i < 5000; i += 1) {
          c.fillStyle = i % 2 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.12)";
          c.fillRect(l * lw + rand() * lw, rand() * H, 3, 3);
        }
        c.fillStyle = "rgba(20,16,26,0.35)";
        c.fillRect(l * lw + 90, 300, 130, 190);
      } else if (l === 1) {
        // Bazaar slabs.
        for (let y = 0; y < H; y += 128) for (let x = 0; x < 4; x += 1) {
          const v = 150 + rand() * 50;
          c.fillStyle = `rgb(${v + 26},${v},${v - 38})`;
          c.fillRect(l * lw + x * (lw / 4) + 3 + ((y / 128) % 2) * 50, y + 3, lw / 4 - 6, 122);
        }
      } else {
        // Parke taşı: cobbles laid in fans.
        const s = l === 2 ? 34 : 40;
        for (let row = 0; row <= H / s + 1; row += 1) for (let k = -1; k <= lw / s + 1; k += 1) {
          const x = l * lw + k * s + (row % 2) * (s / 2);
          const y = row * s + Math.sin((k / (lw / s)) * Math.PI * 3) * 9;
          const v = 0.78 + rand() * 0.42;
          const [r, g, b] = [parseInt(base[l].slice(1, 3), 16), parseInt(base[l].slice(3, 5), 16), parseInt(base[l].slice(5, 7), 16)];
          c.fillStyle = "rgba(24,14,22,0.75)";
          c.fillRect(x, y, s, s);
          c.fillStyle = `rgb(${r * v},${g * v},${b * v})`;
          c.beginPath();
          c.roundRect(x + 2, y + 2, s - 5, s - 5, 9);
          c.fill();
          c.fillStyle = "rgba(255,240,215,0.2)";
          c.beginPath();
          c.roundRect(x + 5, y + 4, s - 14, 7, 4);
          c.fill();
        }
      }
      if (l === 2) for (const f of [0.18, 0.4, 0.6, 0.82]) {
        c.fillStyle = "rgba(20,12,20,0.8)";
        c.fillRect(l * lw + lw * f - 8, 0, 16, H);
        c.fillStyle = "#d9dde4";
        c.fillRect(l * lw + lw * f - 4, 0, 7, H);
      }
      // Faint paint where the three tracks meet.
      c.fillStyle = l === 3 ? "rgba(255,214,61,0.75)" : "rgba(255,246,220,0.3)";
      for (const t of [-0.5, 0.5]) for (let y = 0; y < H; y += 256) c.fillRect(l * lw + lw / 2 + t * 1.45 * px - 3, y + 30, 6, 130);
      c.restore();
    }
  });
}


function mosque(c: CanvasRenderingContext2D, x: number, y: number, s: number, minarets: number[]) {
  const dome = (dx: number, dy: number, r: number) => {
    c.beginPath();
    c.arc(x + dx * s, y - dy * s, r * s, Math.PI, 0);
    c.fill();
    c.fillRect(x + dx * s - 1, y - (dy + r + 10) * s, 2, 12 * s);
  };
  c.fillRect(x - 78 * s, y - 34 * s, 156 * s, 44 * s);
  c.fillRect(x - 44 * s, y - 58 * s, 88 * s, 60 * s);
  dome(0, 56, 42);
  dome(-46, 38, 24);
  dome(46, 38, 24);
  for (const d of [-68, -24, 24, 68]) dome(d, 32, 13);
  for (const m of minarets) {
    c.fillRect(x + (m - 3.500) * s, y - 128 * s, 7 * s, 132 * s);
    for (const b of [66, 98]) c.fillRect(x + (m - 6) * s, y - b * s, 12 * s, 5 * s);
    c.beginPath();
    c.moveTo(x + (m - 5) * s, y - 128 * s);
    c.lineTo(x + m * s, y - 160 * s);
    c.lineTo(x + (m + 5) * s, y - 128 * s);
    c.fill();
  }
}

/** The old city as a cut-out. White on clear, tinted by the hour. */
function drawSkyline(near: boolean) {
  return canvasTexture(2048, 512, (c) => {
    const rand = rng(near ? 21 : 9);
    c.fillStyle = "#fff";
    const ground = near ? 400 : 370;
    c.beginPath();
    c.moveTo(0, 512);
    for (let x = 0; x <= 2048; x += 16) c.lineTo(x, ground - Math.sin(x * 0.0031 + (near ? 1 : 0)) * 34 - Math.sin(x * 0.011) * 10);
    c.lineTo(2048, 512);
    c.fill();
    for (let x = 0; x < 2048; x += 18 + rand() * 24) {
      const h = 26 + rand() * (near ? 58 : 34);
      const y = ground - Math.sin(x * 0.0031 + (near ? 1 : 0)) * 34;
      c.fillRect(x, y - h, 16 + rand() * 28, h + 40);
    }
    if (near) {
      // Galata Tower, right of the road's end.
      const x = 1200;
      const y = 380;
      c.fillRect(x - 25, y - 150, 50, 170);
      c.fillRect(x - 31, y - 156, 62, 14);
      c.fillRect(x - 24, y - 178, 48, 24);
      c.beginPath();
      c.moveTo(x - 31, y - 177);
      c.lineTo(x, y - 250);
      c.lineTo(x + 31, y - 177);
      c.fill();
      c.fillRect(x - 1.5, y - 270, 3, 24);
      mosque(c, 560, 378, 0.75, [-86, 86]);
      mosque(c, 1700, 384, 0.7, [-84, 84]);
    } else {
      mosque(c, 880, 356, 1.4, [-104, -88, 88, 104]);
      mosque(c, 330, 366, 0.9, [-92, 92]);
      mosque(c, 1480, 360, 1.05, [-96, 96]);
      // The bridge to Asia.
      c.fillRect(1660, 338, 388, 5);
      for (const x of [1720, 1960]) c.fillRect(x, 226, 9, 130);
      c.strokeStyle = "#fff";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(1640, 330);
      c.quadraticCurveTo(1690, 300, 1724, 228);
      c.quadraticCurveTo(1842, 440, 1964, 228);
      c.quadraticCurveTo(2000, 300, 2048, 324);
      c.stroke();
    }
  });
}

/* --- the hours ----------------------------------------------------------- */

const HOURS = [
  { top: 0x3b4fa8, mid: 0xf07a86, low: 0xffc074, fog: 0xf5a07c, far: 0xb06a92, near: 0x7a4478, sun: 0xffc489, sunI: 3.1, sky: 0xffc9b8, ground: 0x8a5a68, hemi: 1.75 },
  { top: 0x2a1f6e, mid: 0xb2488c, low: 0xff7d52, fog: 0xa04f80, far: 0x7a3f86, near: 0x4b2a66, sun: 0xff8f6a, sunI: 2.2, sky: 0xd79ae0, ground: 0x5b3a6b, hemi: 1.65 },
  { top: 0x0a0c33, mid: 0x27206a, low: 0x6a3f9c, fog: 0x332a72, far: 0x3d3380, near: 0x231b55, sun: 0x9fb4ff, sunI: 1.35, sky: 0x8f96f0, ground: 0x43326e, hemi: 1.75 },
];

export class World {
  group = new THREE.Group();
  fog = new THREE.Fog(0xf5a07c, 60, 250);
  sun = new THREE.DirectionalLight(0xffffff, 3);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.6);
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private far: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private near: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private facade: THREE.MeshLambertMaterial;
  private solid = worldMaterial();
  private road: THREE.MeshLambertMaterial;
  private halo: THREE.MeshBasicMaterial;
  private water: THREE.MeshBasicMaterial;
  private chunks: { group: THREE.Group; kind: number }[] = [];
  private gulls: THREE.InstancedMesh;
  private a = new THREE.Color();
  private b = new THREE.Color();

  constructor() {
    const facadeMap = drawFacades(false);
    const facadeLit = drawFacades(true);
    this.facade = bend(new THREE.MeshLambertMaterial({ map: facadeMap, emissiveMap: facadeLit, emissive: 0xffffff, emissiveIntensity: 0.4 }), "facade");

    const road = drawRoad();
    road.wrapS = road.wrapT = THREE.RepeatWrapping;
    road.anisotropy = 8;
    this.road = bend(new THREE.MeshLambertMaterial({ map: road }), "road", (s) => {
      // Low sun on polished stone: a long gleam running towards the camera.
      s.fragmentShader = s.fragmentShader.replace(
        "#include <opaque_fragment>",
        `vec3 eye = normalize(vViewPosition); float bump = texture2D(map, vMapUv).g;
        float gleam = pow(clamp(1.0 - eye.y, 0.0, 1.0), 5.0) * smoothstep(0.22, 0.75, bump);
        float path = exp(-pow(eye.x * 3.2 + 0.12, 2.0));
        outgoingLight += mix(vec3(1.0, 0.55, 0.26), vec3(0.5, 0.42, 1.0), uNight) * gleam * (0.22 + path * 0.75);
        #include <opaque_fragment>`,
      );
    });
    this.halo = bend(new THREE.MeshBasicMaterial({ map: softDot(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), "halo");
    this.water = bend(new THREE.MeshBasicMaterial({ color: 0xffffff }), "water", (s) => {
      s.vertexShader = "varying vec3 vW;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vW = (modelMatrix * vec4(position, 1.0)).xyz;");
      s.fragmentShader = "varying vec3 vW;\n" + s.fragmentShader.replace(
        "#include <opaque_fragment>",
        `float w = sin(vW.x * 0.8 + uTime * 1.3 + sin(vW.z * 0.55 + uTime)) * sin(vW.z * 1.7 - uTime * 1.9 + sin(vW.x * 0.31));
        float glint = smoothstep(0.72, 0.98, w);
        outgoingLight = mix(vec3(0.16, 0.24, 0.46), vec3(0.03, 0.05, 0.19), uNight) + w * 0.035;
        outgoingLight += mix(vec3(1.0, 0.62, 0.34), vec3(0.62, 0.52, 1.0), uNight) * (glint * 0.9 + 0.16);
        #include <opaque_fragment>`,
      );
    });

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(800, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { ...U, top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunY: { value: 0.1 } },
        vertexShader: "varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform vec3 top, mid, low; uniform float uNight, uTime, sunY; varying vec3 d;
          float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
          void main() {
            vec3 v = normalize(d); float y = max(v.y, 0.0);
            vec3 c = mix(low, mid, smoothstep(0.0, 0.24, y)); c = mix(c, top, smoothstep(0.16, 0.72, y));
            vec3 s = normalize(vec3(0.09, sunY, -1.0)); float k = max(dot(v, s), 0.0);
            c += vec3(1.0, 0.55, 0.25) * (pow(k, 14.0) * 0.45 + pow(k, 120.0) * 0.5) * (1.0 - uNight * 0.85);
            c = mix(c, vec3(1.0, 0.93, 0.74), smoothstep(0.9976, 0.9982, k) * (1.0 - uNight));
            vec3 m = normalize(vec3(-0.24, 0.52, -1.0)); float mk = dot(v, m); float mo = smoothstep(0.9989, 0.9992, mk) * (1.0 - smoothstep(0.9989, 0.9992, dot(v, normalize(m + vec3(0.024, 0.012, 0.0)))));
            c += (vec3(1.0, 0.96, 0.8) * mo + vec3(0.4, 0.4, 0.8) * pow(max(mk, 0.0), 160.0) * 0.5) * uNight;
            vec2 q = v.xz / (y + 0.16) * 1.6 + uTime * 0.012; float cl = n(q) * 0.5 + n(q * 2.1) * 0.3 + n(q * 4.3) * 0.2;
            float cloud = smoothstep(0.5, 0.82, cl) * smoothstep(0.03, 0.2, y) * (1.0 - smoothstep(0.5, 0.9, y));
            c = mix(c, mix(vec3(1.0, 0.66, 0.55), mid * 1.25, uNight * 0.9), cloud * 0.62);
            vec2 g = v.xy / (abs(v.z) + 0.3) * 70.0; float st = step(0.985, h(floor(g))) * smoothstep(0.42, 0.0, length(fract(g) - 0.5)); c += st * uNight * smoothstep(0.06, 0.3, y) * (0.6 + 0.4 * sin(uTime * 3.0 + h(floor(g)) * 40.0));
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.sky.renderOrder = -10;
    const layer = (near: boolean) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1100, 275), new THREE.MeshBasicMaterial({ map: drawSkyline(near), transparent: true, depthWrite: false, fog: false }));
      m.renderOrder = near ? -8 : -9;
      return m;
    };
    this.far = layer(false);
    this.near = layer(true);

    const gull = new Builder();
    gull.box(0.16, 0.12, 0.6, 0xffffff, [0, 0, 0]);
    gull.box(0.9, 0.04, 0.24, 0xf2f4f7, [-0.5, 0.12, 0], { r: [0, 0.2, 0.32] });
    gull.box(0.9, 0.04, 0.24, 0xf2f4f7, [0.5, 0.12, 0], { r: [0, -0.2, -0.32] });
    this.gulls = new THREE.InstancedMesh(gull.build(), this.solid, 14);
    this.gulls.frustumCulled = false;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0015;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 34, bottom: -22, near: 1, far: 120 });
    this.group.add(this.sky, this.far, this.near, this.gulls, this.hemi, this.sun, this.sun.target);

    for (let i = 0; i < 6; i += 1) this.chunks.push({ group: this.makeChunk(i), kind: i });
    this.chunks.forEach((ch) => this.group.add(ch.group));
  }

  /* --- one stretch of street --------------------------------------------- */

  private makeChunk(kind: number): THREE.Group {
    const [ISTIKLAL, GALATA, BAZAAR, SHORE, AQUEDUCT, SQUARE] = [0, 1, 2, 3, 4, 5];
    const g = new THREE.Group();
    const rand = rng(100 + kind * 13);
    const b = new Builder();
    const halos: { at: V3; r: number; c: number }[] = [];
    const lamp = (at: V3, r: number, c: number) => halos.push({ at, r, c });
    const fPos: number[] = [];
    const fUv: number[] = [];
    const fNor: number[] = [];

    const road = new THREE.PlaneGeometry(HALF * 2, CHUNK, 1, 20);
    road.rotateX(-Math.PI / 2);
    road.translate(0, 0, -CHUNK / 2);
    const ruv = road.attributes.uv;
    for (let i = 0; i < ruv.count; i += 1) ruv.setY(i, ruv.getY(i) * 5);
    const roadMesh = new THREE.Mesh(road, this.road);
    roadMesh.receiveShadow = true;
    g.add(roadMesh);

    for (const s of [-1, 1]) for (let z = 0; z < CHUNK; z += 6) {
      const wide = kind === SHORE && s === 1 ? 2.4 : 3.6;
      b.box(wide, 0.2, 5.96, (z / 6) % 2 ? 0xc7b6a4 : 0xb8a695, [s * (HALF + wide / 2), 0.1, -z - 3]);
      b.box(0.22, 0.24, 6, 0xe8dccb, [s * (HALF + 0.11), 0.12, -z - 3]);
    }

    // Between the lanes: low stone kerbs, planters, and lanterns after dark.
    for (let l = 1; l < 5; l += 1) {
      const x = -HALF + l * LANE_W;
      for (let z = 0; z < CHUNK; z += 6) b.box(0.3, 0.16, 5.9, 0xe2d3bd, [x, 0.08, -z - 3]);
      for (let z = 3 + l; z < CHUNK; z += 10) {
        if (kind === AQUEDUCT && Math.abs(z - 30) < 4) continue;
        if ((z + l) % 4 < 2) {
          b.cyl(0.27, 0.2, 0.34, 0xc4643a, [x, 0.3, -z]);
          for (let k = 0; k < 6; k += 1) b.bead(0.13, [0xe8302a, 0x3c9a45, 0xff5e8e, 0x2f7d38, 0xffc93d, 0x3c9a45][k], [x + Math.cos(k) * 0.15, 0.55 + (k % 3) * 0.07, -z + Math.sin(k) * 0.15]);
        } else {
          b.cyl(0.07, 0.11, 0.7, 0x2b3a3f, [x, 0.45, -z], { seg: 7 });
          b.ball(0.13, 0xffd98a, [x, 0.9, -z], { glow: 2, seg: 8 });
          lamp([x, 0.9, -z], 1.1, 0xffa34a);
        }
      }
    }

    const front = (s: number, z0: number, w: number, h: number, cell: number, x = s * WALL, y0 = 0.15) => {
      const u0 = (cell % 4) / 4 + 0.001;
      const u1 = u0 + 0.248;
      const v1 = cell < 4 ? 0.999 : 0.499;
      const v0 = v1 - 0.498;
      const [za, zb] = s < 0 ? [-z0, -z0 - w] : [-z0 - w, -z0];
      const quad: [number, number, number, number][] = [[za, y0, u0, v0], [zb, y0, u1, v0], [zb, y0 + h, u1, v1], [za, y0, u0, v0], [zb, y0 + h, u1, v1], [za, y0 + h, u0, v1]];
      for (const [z, y, u, v] of quad) {
        fPos.push(x, y, z);
        fUv.push(u, v);
        fNor.push(-s, 0, 0);
      }
    };

    const building = (s: number, z0: number, w: number) => {
      const cell = Math.floor(rand() * 8);
      const f = FACADES[cell];
      const h = 14 + rand() * 7;
      const back = s * (WALL + 4);
      b.box(7.9, h, w, f.wall, [back, h / 2 + 0.1, -z0 - w / 2], { shade: 0.6 });
      front(s, z0, w, h, cell, s * (WALL - 0.02));
      b.box(0.7, 0.35, w + 0.05, f.trim, [s * (WALL - 0.2), h + 0.2, -z0 - w / 2]);
      if (rand() < 0.45) {
        b.add(new THREE.CylinderGeometry(0.1, 5.6, 2.6, 4, 1), 0xb5472c, [back, h + 1.6, -z0 - w / 2], { r: [0, Math.PI / 4, 0], s: [1, 1, w / 8] });
      } else {
        b.cyl(0.6, 0.6, 1.3, 0xd9dde2, [s * (WALL + 2), h + 1, -z0 - w * 0.3]);
        b.cyl(0.5, 0.1, 0.16, 0xe8ecf0, [s * (WALL + 0.8), h + 0.9, -z0 - w * 0.7], { r: [0.9, 0, s * 0.5] });
      }
      const roll = rand();
      if (roll < 0.5) {
        // A cumba: the bay that leans out over the street.
        const cw = w * 0.42;
        const cy = h * 0.42;
        b.box(1.3, h * 0.4, cw, f.wall, [s * (WALL - 0.65), cy + h * 0.14, -z0 - w / 2]);
        b.box(1.5, 0.22, cw + 0.25, f.trim, [s * (WALL - 0.65), cy - h * 0.06, -z0 - w / 2]);
        b.box(1.5, 0.25, cw + 0.25, f.trim, [s * (WALL - 0.65), cy + h * 0.35, -z0 - w / 2]);
        for (let fl = 0; fl < 2; fl += 1) for (const dz of [-cw / 4, cw / 4]) {
          b.box(0.06, h * 0.12, cw * 0.3, rand() < 0.6 ? 0xffd080 : 0x3a4a62, [s * (WALL - 1.32), cy + h * (0.05 + fl * 0.19), -z0 - w / 2 + dz], { glow: 0.7 });
          b.box(1.32, h * 0.12, 0.05, 0xffd080, [s * (WALL - 0.66), cy + h * (0.05 + fl * 0.19), -z0 - w / 2 + cw / 2 + 0.01], { s: [0.6, 1, 1], glow: 0.7 });
        }
      } else if (roll < 0.8) {
        for (const fy of [0.45, 0.66]) {
          b.box(0.95, 0.12, w * 0.6, f.trim, [s * (WALL - 0.45), h * fy, -z0 - w / 2]);
          for (let k = 0; k <= 8; k += 1) b.box(0.04, 0.7, 0.04, 0x22252e, [s * (WALL - 0.9), h * fy + 0.4, -z0 - w * 0.2 - (k / 8) * w * 0.6]);
          b.box(0.05, 0.06, w * 0.6, 0x22252e, [s * (WALL - 0.9), h * fy + 0.76, -z0 - w / 2]);
          b.bead(0.32, 0x3c9a45, [s * (WALL - 0.6), h * fy + 0.35, -z0 - w * 0.3]);
          b.bead(0.24, 0xff5e8e, [s * (WALL - 0.7), h * fy + 0.5, -z0 - w * 0.36]);
        }
      }
      // An awning in stripes, and a lit sign sticking out.
      const n = 8;
      for (let k = 0; k < n; k += 1) b.box(1.7, 0.07, (w * 0.86) / n, k % 2 ? 0xfff6e6 : f.awning, [s * (WALL - 0.8), h * 0.215, -z0 - w * 0.07 - ((k + 0.5) / n) * w * 0.86], { r: [0, 0, s * 0.32], shade: 1 });
      if (rand() < 0.7) {
        const c = [0xff3d9a, 0x2de2e6, 0xffd23d, 0x5dff6b, 0xff7a3d][Math.floor(rand() * 5)];
        const y = h * 0.34;
        b.box(1.2, 0.95, 0.14, 0x1a1020, [s * (WALL - 0.9), y, -z0 - 0.7]);
        b.box(1.06, 0.8, 0.18, c, [s * (WALL - 0.9), y, -z0 - 0.7], { glow: 1.1 });
        b.box(0.7, 0.13, 0.22, 0xffffff, [s * (WALL - 0.9), y + 0.15, -z0 - 0.7], { glow: 1.3 });
        b.box(0.5, 0.1, 0.22, 0xffffff, [s * (WALL - 0.9), y - 0.12, -z0 - 0.7], { glow: 1.3 });
        lamp([s * (WALL - 0.9), y, -z0 - 0.5], 2.4, c);
      }
    };

    for (const s of [-1, 1]) {
      if (kind === SHORE && s === 1) continue;
      let z = 0;
      while (z < CHUNK - 0.01) {
        let w = 7 + rand() * 4;
        if (CHUNK - z - w < 6) w = CHUNK - z;
        if (!(kind === SQUARE && s === -1 && z < 40)) building(s, z, w);
        z += w;
      }
    }

    // Lamps, trees and the people who live here.
    for (const s of [-1, 1]) for (let z = 7; z < CHUNK; z += 15) {
      const x = s * (HALF + 0.8);
      b.cyl(0.07, 0.13, 4.6, 0x20352f, [x, 2.4, -z], { seg: 7 });
      b.cyl(0.24, 0.3, 0.35, 0x20352f, [x, 0.36, -z], { seg: 8 });
      for (const d of [-0.42, 0.42]) {
        b.box(0.5, 0.05, 0.05, 0x20352f, [x + d * 0.5, 4.45, -z]);
        b.ball(0.2, 0xffe2a0, [x + d, 4.66, -z], { glow: 2.3, seg: 8 });
      }
      lamp([x, 4.7, -z + 0.1], 4.2, 0xffa850);
    }
    for (const s of [-1, 1]) for (let z = 14; z < CHUNK; z += 15) {
      if (kind === BAZAAR || (kind === SHORE && s === 1)) continue;
      const x = s * (HALF + 1.9);
      const pink = (z + kind * 7 + s) % 2 === 0;
      b.cyl(0.13, 0.2, 2.6, 0x6d4a34, [x, 1.4, -z], { seg: 7 });
      const leaf = pink ? [0xf06aa8, 0xff9cc8, 0xd9488c] : [0x5b9a3f, 0x7fb84a, 0x3f7d38];
      for (let k = 0; k < 5; k += 1) b.rock(0.75 + rand() * 0.45, leaf[k % 3], [x + (rand() - 0.5) * 1.3, 3.1 + rand() * 1.4, -z + (rand() - 0.5) * 1.5], { shade: 0.6 });
    }
    for (let k = 0; k < 9; k += 1) {
      const s = k % 2 ? 1 : -1;
      const x = s * (HALF + 1.1 + rand() * 1.1);
      const z = 4 + k * 6.3;
      if (k % 3 === 2) catInto(b, [0xff9d3b, 0x30303a, 0xf4efe6][k % 7 % 3], [x, 0.2, -z], 1.1);
      else {
        const c = [0xd42045, 0x1f7fc4, 0xf2bd4a, 0x6b4a8c, 0x2f9a7a][Math.floor(rand() * 5)];
        b.pill(0.22, 0.5, c, [x, 1.05, -z]).pill(0.1, 0.45, 0x2b2f44, [x - 0.1, 0.5, -z]).pill(0.1, 0.45, 0x2b2f44, [x + 0.1, 0.5, -z]);
        b.ball(0.18, 0xd9a273, [x, 1.72, -z], { seg: 8 }).ball(0.19, [0x2a1a14, 0x6b3a1c, 0xe8e8e8][k % 3], [x, 1.78, -z - 0.03], { seg: 8 });
      }
    }

    // Strings of lights over the street; flags on İstiklal.
    if (kind !== BAZAAR) for (let z = 5; z < CHUNK; z += 14) {
      const flags = kind === ISTIKLAL && z % 28 === 5;
      const n = flags ? 15 : 19;
      let prev: V3 | null = null;
      for (let k = 0; k <= n; k += 1) {
        const t = k / n;
        const x = -WALL + t * WALL * 2;
        const y = 13.2 - Math.sin(t * Math.PI) * 2;
        const zz = -z - Math.sin(t * 3) * 2;
        if (flags && k > 0 && k < n) {
          b.box(0.95, 0.65, 0.04, 0xe30a17, [x, y - 0.42, zz], { shade: 0.85 });
          b.ring(0.15, 0.05, 0xffffff, [x - 0.12, y - 0.42, zz + 0.03], { arc: 4.6, r: [0, 0, 0.85], seg: 10 });
          b.bead(0.075, 0xffffff, [x + 0.13, y - 0.42, zz + 0.03]);
        } else if (!flags) {
          const c = kind === GALATA ? [0xffd98a, 0xff6a5a, 0x5ad8ff, 0x8dff7a][k % 4] : 0xffd08a;
          b.bead(0.12, c, [x, y - 0.12, zz], { glow: 2.4 });
          if (k % 2) lamp([x, y - 0.12, zz], 1.5, c);
        }
        if (prev) {
          const dx = x - prev[0];
          const dy = y - prev[1];
          b.box(Math.hypot(dx, dy), 0.025, 0.025, 0x1a1020, [(x + prev[0]) / 2, (y + prev[1]) / 2, (zz + prev[2]) / 2], { r: [0, 0, Math.atan2(dy, dx)] });
        }
        prev = [x, y, zz];
      }
    }

    if (kind === BAZAAR) {
      // Painted arches, and more lamps than anyone could ever carry home.
      const tile = [0x1f6fb5, 0xfff3d6, 0xd42045, 0xf2bd4a];
      for (let z = 5; z < CHUNK; z += 12.5) {
        for (const s of [-1, 1]) {
          b.box(1.3, 5.2, 1.3, 0xe8c88f, [s * (HALF + 1.5), 2.6, -z]);
          for (let k = 0; k < 5; k += 1) b.box(1.36, 0.3, 1.36, tile[k % 4], [s * (HALF + 1.5), 0.9 + k * 0.95, -z]);
          b.box(1.6, 0.35, 1.6, 0xfff3d6, [s * (HALF + 1.5), 5.3, -z]);
        }
        const R = HALF + 1.5;
        const seg = 26;
        for (let k = 0; k < seg; k += 1) {
          const a = ((k + 0.5) / seg) * Math.PI;
          const at: V3 = [Math.cos(a) * R, 5.4 + Math.sin(a) * 8.6, -z];
          const tilt = Math.atan2(Math.cos(a) * 8.6, -Math.sin(a) * R);
          b.box(((Math.PI * R) / seg) * 0.95, 0.9, 1.2, tile[k % 4], at, { r: [0, 0, tilt] });
          b.box(((Math.PI * R) / seg) * 0.95, 1.4, 0.7, 0xe8c88f, [at[0] * 1.06, at[1] + 0.8, at[2]], { r: [0, 0, tilt] });
        }
        for (let k = 0; k < 11; k += 1) {
          const x = -HALF + 1 + k * 2.3;
          const y = 8 + Math.cos(x / 9) * 1.9 + (k % 3) * 0.8;
          const c = [0xff4a5e, 0x3fc3ff, 0xffb52e, 0x5dff8a, 0xc06bff, 0xff7a3d][k % 6];
          const zz = -z - 3 - (k % 4) * 1.6;
          b.cyl(0.015, 0.015, 3.4, 0x2a1a14, [x, y + 1.9, zz], { seg: 4 });
          b.ball(0.36, c, [x, y, zz], { glow: 1.6, s: [1, 1.12, 1], seg: 9 });
          b.cyl(0.12, 0.2, 0.18, 0xe9b949, [x, y + 0.42, zz], { seg: 8 });
          b.add(new THREE.ConeGeometry(0.1, 0.26, 6), 0xe9b949, [x, y - 0.5, zz], { r: [Math.PI, 0, 0] });
          lamp([x, y, zz + 0.3], 2.6, c);
        }
      }
      for (const s of [-1, 1]) for (let z = 10; z < CHUNK; z += 12.5) for (let k = 0; k < 3; k += 1) {
        b.box(1.1, 1.5 - k * 0.2, 0.07, [0xa81733, 0x16407c, 0x2f7d55][k], [s * (HALF + 1.6), 1.2, -z - k * 1.4], { r: [-0.18, 0, 0] });
        b.box(0.7, 1 - k * 0.15, 0.1, 0xf2bd4a, [s * (HALF + 1.6), 1.2, -z - k * 1.4], { r: [-0.18, 0, 0] });
      }
    }

    if (kind === GALATA) {
      const x = 25.5;
      const z = -34;
      b.cyl(5, 5.4, 26, 0xcdb591, [x, 13, z], { seg: 24, shade: 0.62 });
      for (const y of [8, 16, 22]) b.cyl(5.25, 5.25, 0.5, 0xe8d5b2, [x, y, z], { seg: 24 });
      b.cyl(5.9, 5.3, 1.6, 0xe8d5b2, [x, 26.4, z], { seg: 24 });
      b.cyl(4.7, 4.7, 3.4, 0xcdb591, [x, 28.6, z], { seg: 24 });
      for (let k = 0; k < 16; k += 1) {
        const a = (k / 16) * 6.283;
        b.box(0.9, 1.8, 0.3, 0xffd080, [x + Math.cos(a) * 4.7, 28.6, z + Math.sin(a) * 4.7], { r: [0, -a + Math.PI / 2, 0], glow: 1.3 });
        if (k % 2) b.box(0.7, 1.5, 0.3, 0xffc468, [x + Math.cos(a) * 5.15, 19, z + Math.sin(a) * 5.15], { r: [0, -a + Math.PI / 2, 0], glow: 1 });
      }
      b.add(new THREE.ConeGeometry(5.6, 9, 24), 0x4d6f86, [x, 34.8, z], { shade: 0.7 });
      b.ball(0.45, 0xffd23d, [x, 39.6, z], { glow: 1.4 });
      lamp([x - 4, 28.5, z + 4], 13, 0xffa850);
    }

    if (kind === SHORE) {
      const water = new THREE.PlaneGeometry(260, CHUNK, 26, 14);
      water.rotateX(-Math.PI / 2);
      water.translate(HALF + 2.4 + 130, -0.9, -CHUNK / 2);
      g.add(new THREE.Mesh(water, this.water));
      for (let z = 0; z < CHUNK; z += 4) {
        b.box(0.5, 1.4, 3.96, 0xd9c7ab, [HALF + 2.5, -0.1, -z - 2]);
        b.cyl(0.05, 0.05, 0.9, 0x22352f, [HALF + 2.45, 1, -z], { seg: 6 });
        b.box(0.05, 0.05, 4, 0x22352f, [HALF + 2.45, 1.4, -z - 2]);
        b.box(0.04, 0.04, 4, 0x22352f, [HALF + 2.45, 1.05, -z - 2]);
      }
      // Two ferries and the Maiden's Tower.
      for (const [fx, fz, s] of [[34, -12, 1], [62, -48, 1.3]]) {
        b.box(5 * s, 1.6 * s, 17 * s, 0xf7f8fa, [fx, 0.1 * s, fz]);
        b.box(5.1 * s, 0.4 * s, 17.1 * s, 0xe8302a, [fx, -0.5 * s, fz]);
        b.box(4.2 * s, 1.5 * s, 12.5 * s, 0xffffff, [fx, 1.7 * s, fz]);
        b.box(4.3 * s, 0.6 * s, 11.5 * s, 0xffd88a, [fx, 1.8 * s, fz], { glow: 1.1 });
        b.box(4.5 * s, 0.2 * s, 13.2 * s, 0xd9dde2, [fx, 2.5 * s, fz]);
        b.cyl(0.7 * s, 0.8 * s, 2.2 * s, 0xffc21a, [fx, 3.6 * s, fz + s]);
        b.cyl(0.72 * s, 0.72 * s, 0.5 * s, 0x1a1020, [fx, 4.6 * s, fz + s]);
        lamp([fx, 1.8 * s, fz + 9 * s], 9 * s, 0xffb860);
      }
      b.rock(8, 0x7a6a62, [48, -1.4, -30], { s: [1, 0.22, 0.8] });
      b.box(7, 3, 5, 0xf1e6cf, [47, 1.6, -30]).box(7.4, 0.4, 5.4, 0xb5472c, [47, 3.2, -30]);
      b.box(3.2, 8, 3.2, 0xf1e6cf, [49.5, 4, -30]).cyl(2.1, 2.1, 0.4, 0xffffff, [49.5, 8.1, -30]).cyl(1.4, 1.4, 1.8, 0xffd88a, [49.5, 9.1, -30], { glow: 1.2 });
      b.dome(1.6, 0x5d7f8f, [49.5, 10, -30]).cyl(0.06, 0.1, 3, 0xffffff, [49.5, 12.8, -30], { seg: 5 });
      lamp([49.5, 9, -27], 9, 0xffc46a);
    }

    if (kind === AQUEDUCT) {
      // Valens: one arch per lane, straight through.
      const W = 46;
      const shape = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(W / 2, 14.5), new THREE.Vector2(-W / 2, 14.5)]);
      const arch = (cx: number, y0: number, r: number, h: number) => {
        const p = new THREE.Path();
        p.moveTo(cx - r, y0);
        p.lineTo(cx - r, y0 + h);
        p.absarc(cx, y0 + h, r, Math.PI, 0, true);
        p.lineTo(cx + r, y0);
        p.lineTo(cx - r, y0);
        shape.holes.push(p);
      };
      for (let l = -3; l <= 3; l += 1) {
        arch(l * LANE_W, 0.01, 2.14, 5);
        arch(l * LANE_W, 8.9, 1.6, 2.2);
      }
      b.add(new THREE.ExtrudeGeometry(shape, { depth: 3.4, bevelEnabled: false, curveSegments: 10 }), 0xd9b98c, [0, 0, -31.7], { shade: 0.62 });
      b.box(W, 0.5, 3.9, 0xf0dab4, [0, 8, -30]).box(W, 0.6, 4, 0xf0dab4, [0, 14.7, -30]);
      for (let k = 0; k < 60; k += 1) b.box(0.9 + rand(), 0.36, 0.08, k % 2 ? 0xc4a274 : 0xe8cda0, [-W / 2 + rand() * W, 7.3 + Math.floor(rand() * 2) * 7 - rand() * 0.2, -28.27]);
      for (let k = 0; k < 16; k += 1) b.rock(0.5 + rand() * 0.5, k % 2 ? 0x4f8a3a : 0x6fa84a, [-W / 2 + k * 3, 15 + rand() * 0.3, -29], { s: [1.4, 0.6, 1] });
      for (let l = -2; l < 2; l += 1) {
        b.ball(0.2, 0xffd08a, [l * LANE_W + LANE_W / 2, 4.6, -28.1], { glow: 2.2, seg: 8 });
        lamp([l * LANE_W + LANE_W / 2, 4.6, -27.9], 5, 0xff9a40);
      }
    }

    if (kind === SQUARE) {
      // The mosque, set back behind its garden on the left.
      const x = -31;
      const z = -21;
      b.box(12, 0.24, 40, 0x86a85c, [-21.5, 0.08, -20]);
      const stone = 0xefe2c8;
      const lead = 0x7f9aa8;
      b.box(18, 8, 24, stone, [x, 4, z]).box(13, 5, 17, stone, [x, 10, z]);
      b.dome(7.6, lead, [x, 12.4, z], { s: [1, 0.95, 1], shade: 0.65 });
      for (const [dx, dz] of [[0, -8.5], [0, 8.5], [6.500, 0]]) b.dome(4.6, lead, [x + dx, 8.6, z + dz], { shade: 0.65 });
      for (const dz of [-10, -5, 0, 5, 10]) b.dome(2.1, lead, [x + 9.4, 5.2, z + dz], { shade: 0.65 }).box(3.6, 5.2, 4.6, stone, [x + 9.4, 2.6, z + dz]);
      for (const dz of [-10, -5, 0, 5, 10]) b.box(0.2, 2.8, 2, 0xffcf80, [x + 11.25, 2.2, z + dz], { glow: 1 }).add(new THREE.CylinderGeometry(1, 1, 0.2, 14), 0xffcf80, [x + 11.25, 3.6, z + dz], { r: [0, 0, Math.PI / 2], glow: 1 });
      for (let k = 0; k < 9; k += 1) b.box(0.2, 1.4, 0.9, 0xffcf80, [x + 6.55, 10.6, z - 7 + k * 1.75], { glow: 1.1 });
      b.cyl(0.08, 0.16, 2.4, 0xffd23d, [x, 20.6, z], { seg: 6, glow: 0.8 });
      for (const [dx, dz] of [[9.500, -14.500], [9.500, 14.500], [-6, -14.500], [-6, 14.500]]) {
        b.cyl(0.85, 1, 24, stone, [x + dx, 12, z + dz], { seg: 12 });
        for (const y of [13, 19]) b.cyl(1.5, 1, 0.9, 0xfff3dc, [x + dx, y, z + dz], { seg: 12 }).ring(1.4, 0.09, 0xffc868, [x + dx, y + 0.6, z + dz], { r: [Math.PI / 2, 0, 0], glow: 2 });
        b.add(new THREE.ConeGeometry(0.98, 6, 12), 0x5d7888, [x + dx, 27, z + dz]);
        lamp([x + dx, 19.5, z + dz], 6, 0xffb860);
      }
      for (let k = 0; k < 9; k += 1) b.add(new THREE.ConeGeometry(0.75, 5, 7), 0x35633f, [-17.4, 2.6, -2 - k * 4.4], { shade: 0.5 });
      lamp([x + 12, 8, z], 22, 0xff9a50);
    }

    if (fPos.length) {
      const fg = new THREE.BufferGeometry();
      fg.setAttribute("position", new THREE.Float32BufferAttribute(fPos, 3));
      fg.setAttribute("normal", new THREE.Float32BufferAttribute(fNor, 3));
      fg.setAttribute("uv", new THREE.Float32BufferAttribute(fUv, 2));
      g.add(new THREE.Mesh(fg, this.facade));
    }
    g.add(new THREE.Mesh(b.build(), this.solid));

    const hp: number[] = [];
    const hu: number[] = [];
    const hc: number[] = [];
    const col = new THREE.Color();
    for (const h of halos) {
      col.set(h.c);
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        hp.push(h.at[0] + (dx * h.r) / 2, h.at[1] + (dy * h.r) / 2, h.at[2]);
        hu.push((dx + 1) / 2, (dy + 1) / 2);
        hc.push(col.r, col.g, col.b);
      }
    }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute("position", new THREE.Float32BufferAttribute(hp, 3));
    hg.setAttribute("uv", new THREE.Float32BufferAttribute(hu, 2));
    hg.setAttribute("color", new THREE.Float32BufferAttribute(hc, 3));
    const hm = new THREE.Mesh(hg, this.halo);
    hm.renderOrder = 5;
    g.add(hm);
    return g;
  }

  /** Lays the street out around the camera and moves the sun along. */
  update(dist: number, t: number, time: number, camera: THREE.Camera) {
    const first = Math.floor((dist - 26) / CHUNK);
    const total = this.chunks.length;
    for (const { group, kind } of this.chunks) {
      // Each stretch shows up once in every six, wherever the camera is.
      let slot = first + ((((kind - first) % total) + total) % total);
      if (slot > first + VIEW - 1) slot -= total;
      group.visible = slot >= first;
      group.position.z = -slot * CHUNK;
    }

    const night = THREE.MathUtils.clamp((t - 8) / 75, 0, 1);
    const f = night * 2;
    const i = Math.min(1, Math.floor(f));
    const k = f - i;
    const [p, q] = [HOURS[i], HOURS[i + 1]];
    const mix = (out: THREE.Color, key: "top" | "mid" | "low" | "fog" | "far" | "near" | "sun" | "sky" | "ground") => out.copy(this.a.set(p[key])).lerp(this.b.set(q[key]), k);
    U.uNight.value = THREE.MathUtils.smoothstep(night, 0.15, 0.85);
    U.uTime.value = time;
    U.uBendX.value = Math.sin(dist * 0.0042) * 0.00042;
    const s = this.sky.material.uniforms;
    mix(s.top.value, "top");
    mix(s.mid.value, "mid");
    mix(s.low.value, "low");
    s.sunY.value = 0.2 - night * 0.3;
    mix(this.fog.color, "fog");
    mix(this.far.material.color, "far");
    mix(this.near.material.color, "near");
    mix(this.sun.color, "sun");
    this.sun.intensity = p.sunI + (q.sunI - p.sunI) * k;
    mix(this.hemi.color, "sky");
    mix(this.hemi.groundColor, "ground");
    this.hemi.intensity = p.hemi + (q.hemi - p.hemi) * k;
    this.facade.emissiveIntensity = 0.22 + U.uNight.value * 1.05;
    this.halo.color.setScalar(0.12 + U.uNight.value * 0.62);

    const { x, z } = camera.position;
    this.sky.position.set(x, 0, z);
    this.far.position.set(x * 0.8 + 6 + U.uBendX.value * 30000, 44, z - 620);
    this.near.position.set(x * 0.6 - 18 + U.uBendX.value * 42000, 26, z - 560);
    this.sun.position.set(x * 0.5 + 7, 20, -dist - 34);
    this.sun.target.position.set(x * 0.5, 0, -dist - 6);

    const m = new THREE.Matrix4();
    const e = new THREE.Euler();
    for (let g = 0; g < 14; g += 1) {
      const a = time * (0.25 + (g % 4) * 0.06) + g * 2.1;
      const r = 9 + (g % 5) * 5;
      m.makeRotationFromEuler(e.set(0, -a, Math.sin(time * 6 + g) * 0.35));
      m.setPosition(Math.cos(a) * r + (g % 3) * 5, 12 + (g % 6) * 2.4 + Math.sin(a * 2) * 1.5, z - 55 - (g % 4) * 18 + Math.sin(a) * r);
      this.gulls.setMatrixAt(g, m);
    }
    this.gulls.instanceMatrix.needsUpdate = true;
  }
}

