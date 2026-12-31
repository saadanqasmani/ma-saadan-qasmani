import * as THREE from "three";
import { Shape } from "../race/models";

/*
 * Where two fight two: a circus at night. A ring with ropes in the middle of a
 * striped tent, a full house in the dark, spotlights looking for somebody, and
 * a box with a railing for whoever came to watch.
 */

const { sin, cos, PI } = Math;

/** The box: how high its floor is, and where whoever is in it stands. */
export const BOX = { y: 0.42, z: -4 };
/** Whoever is resting stands behind these. */
const ROPES = -1.2;
const WALL = 21;

function canvas(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function star(x: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  x.beginPath();
  for (let i = 0; i < 10; i += 1) { const a = (i / 10) * PI * 2 - PI / 2, q = i % 2 ? r * 0.42 : r; x.lineTo(cx + cos(a) * q, cy + sin(a) * q); }
  x.closePath();
  x.fill();
}

function clown(x: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const dot = (dx: number, dy: number, s: number, c: string) => { x.fillStyle = c; x.beginPath(); x.arc(cx + dx * r, cy + dy * r, s * r, 0, PI * 2); x.fill(); };
  for (const s of [-1, 1]) { dot(s * 0.95, -0.35, 0.42, "#19c6c9"); dot(s * 1.1, 0.1, 0.38, "#19c6c9"); }
  dot(0, 0, 1, "#fff4e2");
  for (const s of [-1, 1]) { dot(s * 0.38, -0.22, 0.2, "#2a1040"); dot(s * 0.33, -0.28, 0.07, "#ffffff"); }
  x.strokeStyle = "#e0142e"; x.lineWidth = r * 0.2; x.lineCap = "round"; x.beginPath(); x.arc(cx, cy + r * 0.12, r * 0.56, 0.35, PI - 0.35); x.stroke();
  dot(0, 0.1, 0.24, "#ff2d3a");
}

export class BigTop {
  private trash: { dispose(): void }[] = [];
  private rows: THREE.Mesh[] = [];
  private beams: THREE.Mesh[] = [];
  private bulbs: THREE.MeshBasicMaterial[] = [];

  constructor(private scene: THREE.Scene, private paint: THREE.Material) {
    this.tent();
    this.ring();
    this.stands();
    this.lights();
  }

  private keep<T extends { dispose(): void }>(t: T) { this.trash.push(t); return t; }
  private add(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = false) {
    const m = new THREE.Mesh(this.keep(geo), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = shadow;
    this.scene.add(m);
    return m;
  }

  /** The canvas: straight up, and then all of it to the one pole. */
  private tent() {
    const t = this.keep(canvas(256, 512, (x) => {
      x.fillStyle = "#8d1230"; x.fillRect(0, 0, 256, 512);
      x.fillStyle = "#d9b98f"; x.fillRect(128, 0, 128, 512);
      // Folds, and the dark that gathers under the roof.
      for (const at of [0, 128, 256]) { const g = x.createLinearGradient(at - 34, 0, at + 34, 0); g.addColorStop(0, "rgba(20,4,40,0)"); g.addColorStop(0.5, "rgba(20,4,40,.6)"); g.addColorStop(1, "rgba(20,4,40,0)"); x.fillStyle = g; x.fillRect(at - 34, 0, 68, 512); }
      const g = x.createLinearGradient(0, 512, 0, 0);
      g.addColorStop(0, "rgba(16,4,38,.9)"); g.addColorStop(0.24, "rgba(30,8,62,.42)"); g.addColorStop(0.5, "rgba(24,6,54,.55)"); g.addColorStop(1, "rgba(12,3,32,.94)");
      x.fillStyle = g; x.fillRect(0, 0, 256, 512);
    }));
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(26, 1);
    const mat = this.keep(new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false }));
    const geo = new THREE.LatheGeometry([[WALL, -2], [WALL, 3], [WALL, 7.5], [WALL * 0.72, 10.6], [WALL * 0.4, 13.6], [0.3, 18]].map(([r, y]) => new THREE.Vector2(r, y)), 78);
    this.add(geo, mat).frustumCulled = false;
    const floor = this.keep(new THREE.MeshStandardMaterial({ color: 0x3a1c3e, roughness: 0.95 }));
    const g = new THREE.CircleGeometry(WALL, 40);
    g.rotateX(-PI / 2);
    this.add(g, floor, 0, -1, 0);

    // The name of the show.
    const sign = this.keep(canvas(1024, 224, (x) => {
      x.fillStyle = "#2a1040"; x.beginPath(); x.roundRect(6, 6, 1012, 212, 60); x.fill();
      x.strokeStyle = "#ffd23f"; x.lineWidth = 10; x.stroke();
      clown(x, 126, 112, 58); clown(x, 898, 112, 58);
      x.font = "900 92px 'Arial Black', Impact, system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
      x.lineJoin = "round"; x.lineWidth = 16; x.strokeStyle = "#5a0d2a"; x.strokeText("CLASH OF", 512, 72, 560); x.fillStyle = "#ffd23f"; x.fillText("CLASH OF", 512, 72, 560);
      x.strokeText("CLOWNS", 512, 158, 560); x.fillStyle = "#ff5a6e"; x.fillText("CLOWNS", 512, 158, 560);
    }));
    const lit = this.keep(new THREE.MeshBasicMaterial({ map: sign, transparent: true, fog: false }));
    lit.color.setScalar(1.05);
    this.add(new THREE.PlaneGeometry(7.6, 1.66), lit, 0, 4.75, -9.4);
    // Bulbs that chase each other round it.
    for (const odd of [0, 1]) {
      const s = new Shape(false);
      for (let i = odd; i < 44; i += 2) {
        const p = (i / 44) * 18.6;
        const [x, y] = p < 7.7 ? [-3.85 + p, 0.9] : p < 9.3 ? [3.85, 0.9 - (p - 7.7) * 1.125] : p < 17 ? [3.85 - (p - 9.3), -0.9] : [-3.85, -0.9 + (p - 17) * 1.125];
        s.ball(0.07, x, y, 0.05, 0xffffff, { seg: 6 });
      }
      const m = this.keep(new THREE.MeshBasicMaterial({ color: 0xffd23f, fog: false }));
      this.bulbs.push(m);
      this.add(s.done(), m, 0, 4.75, -9.35);
    }
    // Flags from the pole to the walls.
    const f = new Shape(false);
    for (let k = -3; k <= 3; k += 1) for (let i = 1; i < 13; i += 1) {
      const p = i / 13, a = PI + k * 0.4;
      const r = p * 15, y = 9.6 - sin(p * PI) * 1.9 - p * 2.8;
      f.add(new THREE.ConeGeometry(0.22, 0.5, 3, 1), sin(a) * r, y, cos(a) * r, [0xffd23f, 0x19c6c9, 0xff5a6e, 0xfff4e2][(i + k + 8) % 4], { rx: PI, sz: 0.12, ry: 0, glow: 0.12 });
    }
    this.add(f.done(), this.paint);
  }

  private ring() {
    const mat = this.keep(canvas(1024, 512, (x) => {
      x.fillStyle = "#234f86"; x.fillRect(0, 0, 1024, 512);
      const g = x.createRadialGradient(512, 200, 40, 512, 200, 560);
      g.addColorStop(0, "rgba(120,205,255,.55)"); g.addColorStop(1, "rgba(10,12,60,.5)");
      x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
      x.strokeStyle = "#ffd23f"; x.lineWidth = 9; x.beginPath(); x.ellipse(512, 210, 235, 150, 0, 0, PI * 2); x.stroke();
      x.fillStyle = "#e23a55"; star(x, 512, 214, 120);
      x.fillStyle = "rgba(255,244,226,.9)"; for (const [a, b] of [[130, 110], [894, 110], [130, 400], [894, 400]]) star(x, a, b, 40);
      // Where people have been thrown about before.
      for (let i = 0; i < 500; i += 1) { x.fillStyle = `rgba(${i % 2 ? "255,255,255" : "0,0,30"},.045)`; const r = 4 + ((i * 37) % 30); x.beginPath(); x.ellipse((i * 331) % 1024, (i * 197) % 512, r * 1.8, r * 0.5, 0, 0, PI * 2); x.fill(); }
      x.fillStyle = "#fff4e2"; x.fillRect(0, 0, 1024, 12); x.fillRect(0, 500, 1024, 12);
    }));
    const top = this.keep(new THREE.MeshStandardMaterial({ map: mat, color: 0xb4b2c4, roughness: 0.8 }));
    const geo = new THREE.PlaneGeometry(17, 8.8);
    geo.rotateX(-PI / 2);
    this.add(geo, top, 0, 0, 2.1).receiveShadow = true;

    const s = new Shape();
    // The side of it, with a light on every star.
    s.box(17.1, 1, 0.12, 0, -0.52, -2.32, 0xb3182f, { r: 0 }).box(17.1, 1, 0.12, 0, -0.52, 6.52, 0xb3182f, { r: 0 });
    for (const q of [-1, 1]) s.box(0.12, 1, 8.8, q * 8.52, -0.52, 2.1, 0xb3182f, { r: 0 });
    // Ropes at the back and the sides. Nothing between the fight and whoever is holding the phone.
    [[0.62, 0xe23a55], [1.04, 0xfff4e2], [1.46, 0x2f7de0]].forEach(([y, c]) => {
      s.cyl(0.034, 0.034, 15.4, 0, y, ROPES, c, { rz: PI / 2, glow: 0.12, seg: 8 });
      for (const q of [-1, 1]) s.cyl(0.034, 0.034, 7.4, q * 7.7, y, ROPES + 3.7, c, { rx: PI / 2, glow: 0.12, seg: 8 });
      for (const q of [-1, 1]) s.box(0.3, 0.1, 0.1, q * 7.52, y, ROPES + 0.03, 0x20122e, { rz: 0 });
    });
    for (const q of [-1, 1]) {
      s.cyl(0.09, 0.09, 1.9, q * 7.7, 0.85, ROPES, 0xc9cbd6, { glow: -0.7 }).ball(0.15, q * 7.7, 1.85, ROPES, 0xffd23f, { glow: -0.6 });
      s.box(0.26, 1.15, 0.26, q * 7.58, 1.04, ROPES + 0.12, q < 0 ? 0x19c6c9 : 0xff5a4a, { ry: PI / 4, r: 0.08 });
      for (const x of [2.6, 5.2]) s.cyl(0.02, 0.02, 0.9, q * x, 1.04, ROPES, 0xfff4e2, { seg: 6 });
      // Steps up to it, and a stool to sit on between beatings.
      s.box(1.1, 0.3, 0.5, q * 9.3, -0.4, -0.6, 0x5b3a86).box(1.1, 0.3, 0.5, q * 9.8, -0.75, -0.6, 0x5b3a86);
      s.cyl(0.24, 0.24, 0.06, q * 6.3, 0.52, -1.75, q < 0 ? 0x19c6c9 : 0xff5a4a, { seg: 18 }).cyl(0.03, 0.03, 0.5, q * 6.3, 0.26, -1.75, 0xc9cbd6, { glow: -0.7, seg: 8 }).cyl(0.2, 0.22, 0.04, q * 6.3, 0.02, -1.75, 0xc9cbd6, { glow: -0.7, seg: 14 });
    }
    // The box, and the railing they lean on.
    s.box(15.5, 1.5, 1.9, 0, BOX.y - 0.76, BOX.z - 0.1, 0x4a1f6e, { r: 0.03 });
    s.cyl(0.05, 0.05, 15.4, 0, BOX.y + 1.02, BOX.z + 0.78, 0xffc94a, { rz: PI / 2, glow: -0.8, seg: 10 }).cyl(0.03, 0.03, 15.4, 0, BOX.y + 0.12, BOX.z + 0.78, 0xffc94a, { rz: PI / 2, glow: -0.8, seg: 8 });
    for (let i = 0; i <= 10; i += 1) {
      const x = -7.6 + i * 1.52;
      s.cyl(0.04, 0.055, 1.1, x, BOX.y + 0.53, BOX.z + 0.78, 0xffc94a, { glow: -0.8, seg: 10 }).ball(0.085, x, BOX.y + 1.12, BOX.z + 0.78, 0xffc94a, { glow: -0.8, seg: 12 });
      // Velvet, hung between the posts.
      if (i < 10) for (let k = 0; k < 7; k += 1) { const p = (k + 0.5) / 7, dip = 0.18 + 0.3 * sin(p * PI); s.box(0.215, dip, 0.035, x + p * 1.52, BOX.y + 0.99 - dip / 2, BOX.z + 0.82 + (k % 2) * 0.012, k % 2 ? 0x9c1430 : 0xb81b3a, { r: 0 }); }
    }
    this.add(s.done(), this.paint, 0, 0, 0, true);
    const b = new Shape(false);
    for (let i = 0; i < 24; i += 1) b.ball(0.05, -8.2 + i * 0.713, -0.08, -2.4, 0xffd23f, { glow: 1.4, seg: 6 });
    this.add(b.done(), this.paint);
  }

  /** A full house. Nobody in it has a face: the light is not on them. */
  private stands() {
    const s = new Shape(false);
    // One staircase, from the top seat down to the floor, bent round the back half.
    for (let r = 5; r >= 0; r -= 1) {
      const R = 9 + r * 1.75, y = -0.2 + r * 0.72;
      s.add(new THREE.LatheGeometry([new THREE.Vector2(R + 1.76, y), new THREE.Vector2(R, y), new THREE.Vector2(R, y - 0.8)], 48, PI * 0.5, PI), 0, 0, 0, r % 2 ? 0x1d0d38 : 0x261244);
    }
    this.add(s.done(), this.paint);
    const coats = [0x241a48, 0x3a1734, 0x182b4a, 0x481f2a, 0x1f3c3e, 0x362952, 0x4a3420];
    const skins = [0x4a3230, 0x5e423c, 0x38252c, 0x523833];
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const groups = [new Shape(false), new Shape(false), new Shape(false)];
    for (let r = 0; r < 6; r += 1) {
      const R = 9.9 + r * 1.75, n = Math.floor((R * PI) / 0.86);
      for (let i = 0; i < n; i += 1) {
        const a = PI * 0.5 + ((i + 0.5 + (rnd() - 0.5) * 0.4) / n) * PI, x = sin(a) * R, z = cos(a) * R, y = -0.2 + r * 0.72;
        if (rnd() < 0.08) continue;
        const q = groups[Math.floor(rnd() * 3)], tall = 0.9 + rnd() * 0.25, c = coats[Math.floor(rnd() * coats.length)];
        q.add(new THREE.CapsuleGeometry(0.24, 0.42 * tall, 2, 7), x, y + 0.44, z, c).ball(0.17, x, y + 0.98 * tall, z, skins[Math.floor(rnd() * 4)], { seg: 7 });
        const hat = rnd();
        if (hat < 0.1) q.add(new THREE.ConeGeometry(0.15, 0.36, 7), x, y + 0.98 * tall + 0.27, z, [0xc9a02a, 0x178f92, 0xb83a50][i % 3]);
        else if (hat < 0.2) q.ball(0.25, x, y + 0.98 * tall + 0.05, z - 0.03, [0x178f92, 0xb83a50, 0xb8702a][i % 3], { seg: 7, sy: 0.8 });
        // Arms up, some of them with a phone in it.
        if (hat > 0.72) { q.cyl(0.05, 0.06, 0.6, x + 0.24, y + 1.02, z, c, { rz: -0.25, seg: 5 }); if (hat > 0.86) q.box(0.09, 0.15, 0.02, x + 0.32, y + 1.4, z + 0.02, 0xbfe6ff, { glow: 1.3, r: 0 }); }
      }
    }
    this.rows = groups.map((q) => this.add(q.done(), this.paint));
  }

  private lights() {
    for (const [x, c, tilt] of [[-7.5, 0x35d6ff, 0.42], [7.5, 0xff4fa8, -0.42], [-2.5, 0xffd98a, 0.12], [2.5, 0xffd98a, -0.12]] as const) {
      const mat = this.keep(new THREE.ShaderMaterial({
        uniforms: { c: { value: new THREE.Color(c) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        vertexShader: "varying float vY; varying vec3 vN, vV; void main(){ vY = uv.y; vec4 m = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix*m; }",
        fragmentShader: "uniform vec3 c; varying float vY; varying vec3 vN, vV; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(c, e*vY*vY*.2); }",
      }));
      const geo = new THREE.CylinderGeometry(0.12, 1.7, 11, 26, 1, true);
      geo.translate(0, -5.5, 0);
      const m = this.add(geo, mat, x, 10, -6.4);
      m.rotation.z = tilt;
      m.userData.tilt = tilt;
      m.renderOrder = 4;
      this.beams.push(m);
    }
    const cyan = new THREE.DirectionalLight(0x4adcff, 1.7), pink = new THREE.DirectionalLight(0xff5ab0, 1.7);
    cyan.position.set(-9, 4.5, -5);
    pink.position.set(9, 4.5, -5);
    this.scene.add(cyan, pink);
  }

  /** `loud`: 0 is murmuring, 1 is on their feet. */
  frame(time: number, loud: number, quality: number) {
    this.rows.forEach((m, i) => { m.position.y = Math.abs(sin(time * (2.2 + loud * 5) + i * 2.1)) * (0.03 + 0.2 * loud); });
    this.beams.forEach((m, i) => { m.visible = quality > 0; m.rotation.z = m.userData.tilt + sin(time * (0.5 + i * 0.13) + i * 1.7) * 0.22; m.rotation.x = sin(time * 0.37 + i) * 0.12; });
    const on = sin(time * 7) > 0;
    this.bulbs.forEach((m, i) => m.color.setHex(on === (i === 0) ? 0xffe27a : 0x7a4a18).multiplyScalar(on === (i === 0) ? 1.5 : 1));
  }

  dispose() { this.trash.forEach((t) => t.dispose()); }
}

/** What the light in the tent looks like to anything shiny: a warm lamp above, cyan on one side and pink on the other. */
export const GLOW = {
  uniforms: {},
  vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: `varying vec3 vD; void main(){ vec3 d = normalize(vD);
    vec3 c = mix(vec3(.10,.04,.16), vec3(.30,.16,.42), smoothstep(-.4,.7,d.y));
    c += vec3(2.4,2.,1.5)*pow(max(dot(d, normalize(vec3(.1,.8,.55))),0.), 14.);
    c += vec3(.1,.8,1.)*pow(max(dot(d, normalize(vec3(-1.,.25,-.5))),0.), 6.)*.9;
    c += vec3(1.,.2,.6)*pow(max(dot(d, normalize(vec3(1.,.25,-.5))),0.), 6.)*.9;
    gl_FragColor = vec4(c, 1.); }`,
};
