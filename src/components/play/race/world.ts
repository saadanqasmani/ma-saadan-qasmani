import { Pace, warm } from "./power";
import * as THREE from "three";
import { BEKCI, castOf, SCALE, speech } from "@/lib/play/race/cast";
import { DISTRICT, DUR, entZ, FINISH, ITEMS, quarterAt, QUARTERS, rng, TRACK, xOf, type ItemId } from "@/lib/play/race/sim";
import { GRAVITY, type Engine, type GameEvent, type Runner } from "./engine";
import { iconUrl } from "./icons";
import {
  bend, bendable, blockShapes, cobbles, crateShape, garlandShape, gasShape, gateShape, HOUSE, houseShape, jumpShapes, makePaint,
  MEDIAN, medianShape, padShape, plateShape, Shape, SIGNS, signPlane, signTexture, skylineShape, slideShapes,
} from "./models";
import { arc, bodyOf, hang } from "./motion";
import { buildRig, moveBody, setPose, type Pose, type Rig } from "./people";
import { Mirror, Post, Selfie, wet } from "./post";

const AHEAD = 125;
const FOG = 0x8c4468;
/** One laying of the cobble pattern, in metres. */
const STONES = 7.2;

/** One shape drawn many times. Filled afresh every frame. */
export class Pool {
  mesh: THREE.InstancedMesh;
  n = 0;
  private static m = new THREE.Matrix4();
  private static q = new THREE.Quaternion();
  private static e = new THREE.Euler();
  private static p = new THREE.Vector3();
  private static s = new THREE.Vector3();
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly max: number, scene: THREE.Scene, shadow = false, tinted = false) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (tinted) {
      this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
      this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    scene.add(this.mesh);
  }
  begin() {
    this.n = 0;
  }
  put(x: number, y: number, z: number, s = 1, rx = 0, ry = 0, rz = 0, color?: THREE.Color, sy = s) {
    if (this.n >= this.max) return;
    Pool.m.compose(Pool.p.set(x, y, z), Pool.q.setFromEuler(Pool.e.set(rx, ry, rz)), Pool.s.set(s, sy, s));
    this.mesh.setMatrixAt(this.n, Pool.m);
    if (color && this.mesh.instanceColor) this.mesh.setColorAt(this.n, color);
    this.n += 1;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; life: number; age: number; c: THREE.Color; grow: number; spin: number };

export const SKY = {
  vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
  fragmentShader: `
    varying vec3 vP; uniform float time;
    float h(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p*=2.1; a*=.5; } return s; }
    void main(){
      float y = vP.y;
      vec3 c = mix(vec3(1.0,.42,.16), vec3(.86,.2,.36), smoothstep(-.02,.13,y));
      c = mix(c, vec3(.3,.09,.42), smoothstep(.1,.34,y));
      c = mix(c, vec3(.045,.03,.17), smoothstep(.3,.8,y));
      vec3 sun = normalize(vec3(-.24,.07,-1.));
      float d = max(dot(vP, sun), 0.);
      c += vec3(1.,.55,.2)*pow(d, 14.)*.55 + vec3(1.,.8,.45)*smoothstep(.9975,.9985,d)*2.6;
      vec2 q = vP.xz/(abs(y)+.12);
      float cl = smoothstep(.48,.85, fbm(q*1.3+vec2(time*.012,0.)));
      c = mix(c, mix(vec3(1.,.5,.35), vec3(.42,.16,.42), smoothstep(.05,.4,y)), cl*.6*smoothstep(-.02,.1,y));
      vec2 g = floor(vP.xy*170.); float st = step(.9965, h(g))*smoothstep(.25,.6,y)*(1.-cl);
      c += st*(.6+.4*sin(time*2.+h(g+3.)*40.));
      gl_FragColor = vec4(c, 1.);
    }`,
};

/** Everything a runner can be going through, done to the picture. */
export const FEEL = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, trip: { value: 0 }, rush: { value: 0 }, danger: { value: 0 }, drunk: { value: 0 }, grey: { value: 0 }, aspect: { value: 1 }, px: { value: new THREE.Vector2() } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform float time, trip, rush, danger, drunk, grey, aspect; uniform vec2 px;
    vec3 hue(vec3 c, float a){ const vec3 k = vec3(.57735); float s=sin(a), o=cos(a); return c*o + cross(k,c)*s + k*dot(k,c)*(1.-o); }
    void main(){
      vec2 p = vUv - .5; p.x *= aspect; float r = length(p);
      vec2 uv = vUv;
      uv += trip*.022*vec2(sin(vUv.y*9.+time*2.1)+.5*sin(vUv.y*21.-time*1.6), cos(vUv.x*8.+time*1.8)+.4*cos(r*24.-time*3.));
      float a = trip*.16*sin(time*.9)*smoothstep(.0,.8,r) + drunk*.05*sin(time*1.7);
      vec2 c = uv-.5; c = mat2(cos(a),-sin(a),sin(a),cos(a))*c; c *= 1. - trip*.05*(1.+sin(time*1.3)) - drunk*.03;
      uv = c+.5;
      vec2 dir = (vUv-.5);
      float ca = .003*rush*r + .013*trip*(.6+.4*sin(time*1.5)) + .008*drunk;
      vec3 col = vec3(texture2D(tDiffuse, uv+dir*ca*2.).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv-dir*ca*2.).b);
      // Edges brought back to what they were before the picture was scaled to the screen, and never past their neighbours.
      if (trip + drunk < .01 && px.x > 0.) {
        vec3 n = texture2D(tDiffuse, uv+vec2(0.,px.y)).rgb, s = texture2D(tDiffuse, uv-vec2(0.,px.y)).rgb, e = texture2D(tDiffuse, uv+vec2(px.x,0.)).rgb, w = texture2D(tDiffuse, uv-vec2(px.x,0.)).rgb;
        col = clamp(col + (col - (n+s+e+w)*.25)*.55, min(col, min(min(n,s),min(e,w))), max(col, max(max(n,s),max(e,w))));
      }
      float blur = rush*.028*smoothstep(.12,.75,r) + drunk*.03;
      if (blur > .001) { vec3 s = col; for (int i=1;i<7;i++) s += texture2D(tDiffuse, uv - dir*blur*float(i)/6.).rgb; col = s/7.; }
      if (trip > .001) {
        vec3 ghost = texture2D(tDiffuse, .5+(uv-.5)*(1.-.06*trip*(1.+sin(time*2.)))).rgb;
        col = mix(col, max(col, ghost*.9), .5*trip);
        vec3 hc = hue(col, time*.9 + r*7. + sin(vUv.y*6.+time)*1.2);
        col = mix(col, max(hc,0.)*1.12, .62*trip);
        col += trip*.05*(.5+.5*cos(6.283*(r*3.-time*.35+vec3(0.,.33,.67))));
      }
      if (drunk > .001) col = mix(col, .5*(col+texture2D(tDiffuse, uv+vec2(.018*sin(time*1.4),.006)).rgb), drunk*.9);
      // The grade: deeper shadows, richer colour. Light is still linear here.
      col = max(col, 0.); float l = dot(col, vec3(.2126,.7152,.0722));
      col = max(mix(vec3(l), col, 1.32), 0.) * mix(1., clamp(pow(l / .32 + .001, .38), .0, 1.12), .85);
      float edge = smoothstep(.32,.85, length((vUv-.5)*vec2(1.25,1.)));
      float beat = .5+.5*sin(time*4.4);
      col = mix(col, mix(vec3(.95,.03,.08), vec3(.05,.16,1.), smoothstep(.35,.65,beat))*(1.1), edge*danger*.62);
      col *= 1. - .34*smoothstep(.45,1.05,length((vUv-.5)*vec2(1.1,1.35)));
      col = mix(col, vec3(dot(col, vec3(.3,.59,.11)))*vec3(.85,.85,1.), grey*.75);
      gl_FragColor = vec4(col,1.);
    }`,
};

const SOLID = new Set(["jump", "slide", "block", "crate", "gas"]);

export class World {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(66, 1, 0.1, 700);
  private post: Post;
  private mirror = new Mirror();
  private sun: THREE.DirectionalLight;
  private sky: THREE.Mesh;
  private skyline: THREE.Mesh;
  private road!: THREE.Mesh;
  /** From kerb to kerb. */
  private wide: number;
  private paint = makePaint();
  private rigs: Rig[] = [];
  /** A few watchmen, sent to whoever they matter most to. */
  private cops: Rig[] = [];
  private beat = new Map<string, number>();
  private beams: THREE.Mesh[] = [];
  private shields: THREE.Mesh[] = [];
  private pools: Record<string, Pool[]> = {};
  private icons = new Map<ItemId, Pool>();
  private bits: Bit[] = [];
  private puffs: Bit[] = [];
  private tags: { el: HTMLDivElement; name: HTMLSpanElement; dist: HTMLSpanElement; say: HTMLDivElement }[] = [];
  private trash: { dispose(): void }[] = [];
  private cam = { x: 0, y: 5, z: 8, lx: 0, ly: 1, lz: -10, ready: false, fov: 66 };
  private shake = 0;
  private flash = 0;
  private time = 0;
  private power = new Pace();
  private get quality() { return this.power.quality; }
  private size = { w: 1, h: 1 };
  private off: () => void;

  constructor(private canvas: HTMLCanvasElement, private labels: HTMLElement, private g: Engine) {
    this.wide = g.street.tracks * TRACK + 0.7;
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
    this.renderer = r;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.Fog(FOG, 58, AHEAD + 14);

    const skyMat = new THREE.ShaderMaterial({ ...SKY, uniforms: { time: { value: 0 } }, side: THREE.BackSide, depthWrite: false, fog: false });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), skyMat);
    this.sky.frustumCulled = false;
    const skyScene = new THREE.Scene();
    skyScene.add(this.sky);
    const pm = new THREE.PMREMGenerator(r);
    const env = pm.fromScene(skyScene, 0.02, 0.1, 1000);
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = 0.5;
    this.trash.push(env, pm, skyMat, this.sky.geometry);
    this.scene.add(this.sky);

    this.scene.add(new THREE.HemisphereLight(0xa88cff, 0x6a3428, 0.95));
    // The low sun throws the shadows; this one keeps backs readable.
    const back = new THREE.DirectionalLight(0xffe2d0, 1.0);
    back.position.set(3, 9, 12);
    this.scene.add(back);
    this.sun = new THREE.DirectionalLight(0xffa563, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.quality > 1 ? 2048 : 1024);
    if (this.quality === 0) this.sun.castShadow = false;
    // A low sun through dusty air: edges are soft.
    this.sun.shadow.radius = 3.2;
    const sc = this.sun.shadow.camera;
    sc.left = -17; sc.right = 17; sc.top = 34; sc.bottom = -12; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    this.scene.traverse((o) => { if (o instanceof THREE.Light) o.layers.enable(1); });
    this.trash.push(this.selfie);

    const farMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    this.skyline = new THREE.Mesh(skylineShape(), farMat);
    this.skyline.frustumCulled = false;
    this.scene.add(this.skyline);
    this.trash.push(farMat, this.skyline.geometry);

    this.buildStreet();
    this.buildThings();
    this.buildFinish();
    this.buildPeople();

    this.post = new Post(r, this.scene, this.camera, new THREE.Vector3(-0.24, 0.07, -1), FEEL);
    // A glow on the lamps, not a haze over the street.
    this.post.spill(0.2, 1.2);

    this.off = g.on((e) => this.react(e));
    this.resize();
    void this.prepare(Promise.all(this.rigs.map((q) => q.ready)));
  }

  /* --- building ----------------------------------------------------------------------- */

  private buildStreet() {
    const tex = cobbles();
    this.trash.push(tex.map, tex.normal, tex.rough);
    const L = 180;
    const geo = new THREE.PlaneGeometry(this.wide, L, 6, 90);
    geo.rotateX(-Math.PI / 2);
    for (const t of [tex.map, tex.normal, tex.rough]) t.repeat.set(this.wide / STONES, L / STONES);
    const mat = bendable(new THREE.MeshStandardMaterial({ map: tex.map, normalMap: tex.normal, roughnessMap: tex.rough, color: QUARTERS[0].tint, roughness: 0.95, normalScale: new THREE.Vector2(1.1, 1.1), envMapIntensity: 1.5 }), (s) => wet(s, this.mirror));
    this.road = new THREE.Mesh(geo, mat);
    this.road.receiveShadow = true;
    this.road.frustumCulled = false;
    this.scene.add(this.road);
    this.trash.push(geo, mat);
  }

  private finish = new THREE.Group();
  /** An arch over the road with what everybody is running for on it, and a chequered line. */
  private buildFinish() {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 256;
    const x = c.getContext("2d")!;
    const gr = x.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, "#ffe14d"); gr.addColorStop(1, "#ff9a2e");
    x.fillStyle = gr; x.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 64; i += 1) for (const [row, y] of [[0, 0], [1, 16], [0, 224], [1, 240]]) { x.fillStyle = (i + row) % 2 ? "#12051f" : "#fff8ea"; x.fillRect(i * 16, y, 16, 16); }
    x.fillStyle = "#12051f"; x.textAlign = "center"; x.textBaseline = "middle";
    x.font = "900 132px system-ui, sans-serif";
    x.fillText("🍛 BİRYANİ 🍛", 512, 134, 960);
    const sign = new THREE.CanvasTexture(c);
    sign.colorSpace = THREE.SRGBColorSpace; sign.anisotropy = 4;
    const k = document.createElement("canvas");
    k.width = 64; k.height = 8;
    const y = k.getContext("2d")!;
    for (let i = 0; i < 32; i += 1) for (let j = 0; j < 4; j += 1) { y.fillStyle = (i + j) % 2 ? "#12051f" : "#fff8ea"; y.fillRect(i * 2, j * 2, 2, 2); }
    const line = new THREE.CanvasTexture(k);
    line.colorSpace = THREE.SRGBColorSpace; line.magFilter = THREE.NearestFilter;
    const w = this.wide, high = w * 0.17;
    const signGeo = new THREE.PlaneGeometry(w + 1, high), lineGeo = new THREE.PlaneGeometry(w, w / 8), posts = new Shape();
    for (const s of [-1, 1]) posts.box(0.5, 6 + high, 0.5, s * (w / 2 + 0.3), (6 + high) / 2, 0, 0xff3d9a, { glow: 0.3 });
    const postGeo = posts.done();
    lineGeo.rotateX(-Math.PI / 2);
    const signMat = bendable(new THREE.MeshBasicMaterial({ map: sign, side: THREE.DoubleSide, fog: false })), lineMat = bendable(new THREE.MeshBasicMaterial({ map: line, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    const banner = new THREE.Mesh(signGeo, signMat), strip = new THREE.Mesh(lineGeo, lineMat), frame = new THREE.Mesh(postGeo, this.paint);
    banner.position.set(0, 5.6 + high / 2, 0.3);
    strip.position.y = 0.03;
    for (const m of [banner, strip, frame]) { m.frustumCulled = false; this.finish.add(m); }
    this.finish.position.z = -FINISH;
    this.finish.visible = false;
    this.scene.add(this.finish);
    this.trash.push(sign, line, signGeo, lineGeo, postGeo, signMat, lineMat);
  }

  private pool(key: string, geos: THREE.BufferGeometry[], max: number, shadow = false, tinted = false, mat: THREE.Material = this.paint) {
    this.pools[key] = geos.map((g) => {
      this.trash.push(g);
      return new Pool(g, mat, max, this.scene, shadow, tinted);
    });
  }

  private buildThings() {
    this.pool("jump", jumpShapes(), 40, true);
    this.pool("slide", slideShapes(), 40, true);
    this.pool("block", blockShapes(), 30, true);
    this.pool("crate", [crateShape()], 60, true);
    this.pool("gas", [gasShape()], 30, true);
    this.pool("plate", [plateShape()], 120);
    this.pool("pad", [padShape()], 20);
    this.pool("median", [0, 1, 2].map(medianShape), 16);
    this.pool("garland", [0, 1].map(garlandShape), 40);
    this.pool("gate", [gateShape(this.wide)], 3);
    this.pool("house", Array.from({ length: 8 }, (_, i) => houseShape(i)), 10);

    const signs = signTexture();
    const signMat = bendable(new THREE.MeshBasicMaterial({ map: signs, color: new THREE.Color(1.5, 1.5, 1.5) }));
    this.trash.push(signs, signMat);
    this.pool("sign", SIGNS.map((_, i) => signPlane(i, 4.6, 1.15)), 8, false, false, signMat);

    const loader = new THREE.TextureLoader();
    const quad = new THREE.PlaneGeometry(1.5, 1.5);
    this.trash.push(quad);
    for (const id of Object.keys(ITEMS) as ItemId[]) {
      const t = loader.load(iconUrl(id));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      const mat = bendable(new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.4, color: new THREE.Color(1.15, 1.15, 1.15) }));
      this.trash.push(t, mat);
      this.icons.set(id, new Pool(quad, mat, 24, this.scene));
    }

    this.pool("halo", [new Shape().ring(0.85, 0.055, 0, 0.08, 0, 0xffffff, { rx: Math.PI / 2, glow: 2.4, seg: 28 }).ring(0.55, 0.03, 0, 0.08, 0, 0xffffff, { rx: Math.PI / 2, glow: 1.6, seg: 24 }).done()], 60, false, true);
    this.pool("bit", [new Shape().box(0.2, 0.2, 0.2, 0, 0, 0, 0xffffff, { r: 0, glow: 0.4 }).done()], 260, false, true);
    this.pool("bottle", [new Shape().cyl(0.16, 0.16, 0.55, 0, -0.05, 0, 0xa85a16, { glow: 0.5 }).cyl(0.06, 0.15, 0.24, 0, 0.34, 0, 0xa85a16, { glow: 0.5 }).cyl(0.065, 0.065, 0.2, 0, 0.54, 0, 0xffd23f, { glow: 0.5 }).cyl(0.165, 0.165, 0.24, 0, -0.04, 0, 0xfff1c9, { glow: 0.3 }).done()], 8, false);

    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, "rgba(255,255,255,.75)");
    gr.addColorStop(0.5, "rgba(255,255,255,.32)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
    const soft = new THREE.CanvasTexture(c);
    const softMat = bendable(new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, opacity: 0.55 }));
    this.trash.push(soft, softMat);
    this.pool("puff", [new THREE.PlaneGeometry(1, 1)], 260, false, true, softMat);
    this.pools.puff[0].mesh.renderOrder = 5;
  }

  private buildPeople() {
    const beam = new THREE.ConeGeometry(1.5, 7, 20, 1, true);
    beam.translate(0, -3.5, 0);
    beam.rotateX(Math.PI / 2 - 0.12);
    const beamMat = bendable(new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    const orb = new THREE.SphereGeometry(1.35, 24, 16);
    const orbMat = bendable(new THREE.MeshStandardMaterial({ color: 0x2a7bff, emissive: 0x1446ff, emissiveIntensity: 0.7, transparent: true, opacity: 0.26, roughness: 0.08, depthWrite: false }));
    this.trash.push(beam, beamMat, orb, orbMat);
    for (let i = 0; i < Math.min(3, this.g.runners.length); i += 1) {
      const cop = buildRig(BEKCI);
      cop.root.scale.multiplyScalar(1.12);
      const cone = new THREE.Mesh(beam, beamMat);
      cone.position.set(-0.45, 1.05, -0.4);
      cone.frustumCulled = false;
      cop.root.add(cone);
      this.scene.add(cop.root);
      this.cops.push(cop);
      this.beams.push(cone);
      this.trash.push(cop);
    }
    for (const r of this.g.runners) {
      // Yours has a portrait of its own, and a few of the others will be looked at closely too.
      const rig = buildRig(castOf(r.look), { fine: this.quality > 0 && (r.me || this.g.runners.length <= 3) });
      if (r.me) void rig.ready.then(() => rig.root.traverse((o) => { if (o instanceof THREE.Mesh) o.layers.enable(1); }), () => undefined);
      this.scene.add(rig.root);
      this.rigs.push(rig);
      const s = new THREE.Mesh(orb, orbMat);
      s.frustumCulled = false;
      this.scene.add(s);
      this.shields.push(s);
      this.trash.push(rig);

      const el = document.createElement("div");
      el.className = "race-tag";
      const name = document.createElement("span");
      name.textContent = r.name;
      const dist = document.createElement("span");
      dist.className = "race-tag__d";
      el.append(name, dist);
      this.labels.append(el);
      const say = document.createElement("div");
      say.className = "race-say race-say--run";
      say.style.display = "none";
      this.labels.append(say);
      this.tags.push({ el, name, dist, say });
    }
  }

  /* --- things that happen ------------------------------------------------------------------ */

  private at(r: Runner): [number, number, number] {
    return [r.x, hang(r.y, r.vy, GRAVITY), -r.d];
  }

  private burst(n: number, x: number, y: number, z: number, colors: number[], power: number, size = 1) {
    for (let i = 0; i < n && this.bits.length < 255; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const u = Math.random();
      this.bits.push({
        x, y, z, vx: Math.cos(a) * power * u, vy: power * (0.4 + Math.random() * 0.9), vz: Math.sin(a) * power * u - power * 0.5,
        s: size * (0.5 + Math.random()), life: 0.7 + Math.random() * 0.5, age: 0, c: new THREE.Color(colors[i % colors.length]), grow: 0, spin: Math.random() * 12,
      });
    }
  }
  private puff(x: number, y: number, z: number, color: number, size: number, life: number, v: [number, number, number], grow = 1.6) {
    if (this.puffs.length > 250) return;
    this.puffs.push({ x, y, z, vx: v[0], vy: v[1], vz: v[2], s: size, life, age: 0, c: new THREE.Color(color), grow, spin: 0 });
  }

  private react(e: GameEvent) {
    const [x, y, z] = this.at(e.who);
    const mine = e.who === this.g.focus;
    // What it does to the body, before what it does to the air around it.
    if (e.e === "crash") this.knock(e.who, "chest", 0, 1, 9);
    if (e.e === "smash") this.knock(e.who, "chest", 0, 1, 3);
    if (e.e === "boom") this.knock(e.who, "chest", 0.3, 1, 11);
    if (e.e === "shove") this.knock(e.who, "chest", Math.sign(xOf(e.who.track, this.g.street.tracks) - e.who.x) || 1, 0, 7);
    if (e.e === "hit" && e.result === "hit") this.knock(e.who, "head", 0.4, 1, 7);
    if (e.e === "arrested") { this.fellAt.set(e.who.id, this.time); this.knock(e.who, "chest", 0, -1, 6); }
    switch (e.e) {
      case "land": for (let i = 0; i < 5; i += 1) this.puff(x + (Math.random() - 0.5), 0.2, z, 0xd9b9a8, 0.7, 0.45, [(Math.random() - 0.5) * 3, 1, 0]); break;
      case "smash": this.burst(26, x, 0.7, z - 1, [0xc98440, 0x8f5423, 0xffb31f, 0xe9b277], 8, 1.3); if (mine) this.shake = 0.25; break;
      case "crash": this.burst(22, x, 1, z - 1, [0xffffff, 0xffd23f, 0xff5a3d], 8); if (mine) { this.shake = 0.7; this.flash = 1; } break;
      case "boom":
        this.burst(50, x, 0.8, z - 1, [0xff5a1f, 0xffc12e, 0xfff0b0, 0x33202a], 14, 1.5);
        for (let i = 0; i < 18; i += 1) this.puff(x, 1, z - 1, i % 3 ? 0xff7a2a : 0x4a3440, 2.4, 0.9, [(Math.random() - 0.5) * 9, 2 + Math.random() * 6, (Math.random() - 0.5) * 9], 3);
        if (mine) { this.shake = 1.1; this.flash = 1; }
        break;
      case "plate": this.burst(4, x, y + 0.9, z - 0.6, [0xffd23f, 0xfff3c0], 4, 0.6); break;
      case "treat": this.burst(40, x, 1.4, z, [0xffd23f, 0xff3d9a, 0x4dffd2], 9); break;
      case "pick": this.burst(14, x, y + 1.2, z - 0.8, ITEMS[e.item].kind === "bad" ? [0xff2347, 0x6a0520] : [0x4dffd2, 0xffd23f, 0xffffff], 7); break;
      case "pad": this.burst(16, x, 0.4, z, [0x4dffd2, 0xffffff], 8); break;
      case "hit": {
        if (e.result === "hit" && e.item === "beer") this.burst(26, x, 1.2, z - 0.4, [0xffb31f, 0xfff6e0, 0xa85a16], 8);
        if (e.result === "hit" && e.item === "raita") this.burst(34, x, 1.5, z - 0.4, [0xffffff, 0xf4fff0, 0x9ad66a], 9, 1.2);
        if (e.result === "hit" && e.item === "elaichi") this.burst(22, x, 1.5, z - 0.4, [0x8bd450, 0x4f9a2c], 7);
        if (e.item === "smoke") for (let i = 0; i < 26; i += 1) this.puff(x + (Math.random() - 0.5) * 2.4, 0.8 + Math.random() * 1.8, z - Math.random() * 3, [0x9dff8a, 0xc58bff, 0x6affd8][i % 3], 1.6, 1.8, [(Math.random() - 0.5) * 2, 0.7, -e.who.v * 0.7], 2.4);
        if (e.result === "blocked") this.burst(24, x, 1.2, z, [0x2a7bff, 0xffffff], 9);
        if (e.result === "batted") this.burst(14, x, 1.2, z - 0.5, [0xffd23f, 0xffffff], 12);
        if (mine && e.result === "hit") this.shake = 0.5;
        break;
      }
      case "shove": this.burst(10, x, y + 1.1, z, [0xffffff, 0xffd23f], 6, 0.7); if (mine) this.shake = 0.35; break;
      case "caught": if (mine) this.shake = 0.8; break;
      case "right": this.burst(40, x, 2, z, [0x4dffd2, 0xffd23f, 0xffffff], 9); break;
      case "win": this.burst(90, x, 2.4, z, [0xffd23f, 0xff3d9a, 0x2de2e6, 0xa6ff4d], 13, 1.2); break;
    }
  }

  /* --- every frame -------------------------------------------------------------------------- */

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.size = { w, h };
    const ratio = this.power.ratio(w, h);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.post.size(w, h, ratio, this.quality);
    this.mirror.size(w, h, ratio, this.quality);
    this.camera.aspect = w / h;
  }

  /** Drops detail when a device cannot keep up, and brings it back when it can. */
  private pace(dt: number) {
    if (!this.drawn || !this.power.tick(dt)) return;
    // Turning the light's shadow off outright would rebuild every material on the spot.
    this.renderer.shadowMap.autoUpdate = this.quality > 0;
    this.sun.shadow.intensity = this.quality > 0 ? 1 : 0;
    this.resize();
  }
  /** Nothing is shown until everything has been built once, or it has taken too long. */
  private drawn = false;
  private async prepare(dressed: Promise<unknown>) {
    const late = new Promise((ok) => setTimeout(ok, 3500));
    await Promise.race([dressed.then(() => (this.gone ? undefined : warm(this.renderer, this.scene, this.camera)), () => undefined), late]);
    this.drawn = true;
  }

  frame(dt: number) {
    const g = this.g;
    this.time += dt;
    this.pace(dt);
    const f = g.focus;
    const high = Math.min(1, f.trip * 0.8) * (f.trip > 0 ? 1 : 0);

    // The street wanders on its own, and more so if you have been smoking.
    const sway = Math.sin(f.d * 0.0045) * 0.00055 + high * Math.sin(this.time * 1.1) * 0.0022;
    bend.value.x += (sway - bend.value.x) * Math.min(1, dt * 2.5);
    bend.value.y += (0.0006 + high * Math.sin(this.time * 1.7) * 0.0011 - bend.value.y) * Math.min(1, dt * 2.5);

    this.moveCamera(f, dt);
    this.placeStreet();
    this.placeEnts(f, dt);
    this.placePeople(dt);
    this.placeFlights();
    this.placeBits(dt);
    this.placeTags(f);

    const u = this.post.grade.uniforms;
    const near = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, dt * k);
    u.time.value = this.time;
    u.trip.value = near(u.trip.value, high, 2.2);
    u.rush.value = near(u.rush.value, f.boost > 0 ? 1 : 0, 5);
    u.drunk.value = near(u.drunk.value, f.drink > 0 ? 1 : 0, 3);
    const close = f.me && !f.out && !g.winner && g.t > 1 ? Math.max(0, Math.min(1, (2.3 - g.lead) / 1.8)) : 0;
    this.flash = Math.max(0, this.flash - dt * 2.4);
    u.danger.value = near(u.danger.value, f.quiz ? 0.8 : Math.max(close, this.flash * 0.6), 8);
    u.grey.value = near(u.grey.value, g.me?.out && f === g.me ? 1 : 0, 2);
    (this.sky.material as THREE.ShaderMaterial).uniforms.time.value = this.time;
    this.mirror.uniforms.uTime.value = this.time;
    this.mirror.uniforms.uWet.value += ([0.46, 0.4, 0.62, 0.5, 0.44][quarterAt(f.d) % 5] - this.mirror.uniforms.uWet.value) * Math.min(1, dt);
    if (!this.drawn) return;
    this.mirror.draw(this.renderer, this.scene, this.camera, this.sun, [this.road, ...this.rigs.flatMap((q) => (q.vibe ? [q.vibe.group] : [])), this.pools.puff[0].mesh]);
    this.post.render(dt, this.time);
    this.portrait();
  }

  private selfie = new Selfie();
  /** From behind, you never see who you are. So your face is in the corner, doing whatever you are doing. */
  private portrait() {
    const g = this.g, i = g.runners.findIndex((r) => r.me), rig = this.rigs[i];
    if (!rig?.bones || g.runners[i].out || g.winner || g.runners[i].quiz || g.t < -1) return;
    this.selfie.draw(this.renderer, this.scene, rig, this.size, this.quality);
  }

  private moveCamera(f: Runner, dt: number) {
    const g = this.g;
    const c = this.cam;
    const [x, y, z] = this.at(f);
    const tall = this.size.h > this.size.w;
    // The bigger the crowd, the further back: you want to see who you are among.
    const crowd = Math.min(1, (this.g.street.tracks - 5) / 7);
    let tx = f.x * 0.84;
    let ty = 4.1 + crowd * 1.1 + y * 0.35;
    let tz = z + 5.9 + crowd * 1.9;
    let lx = f.x * 0.9;
    let ly = 1.3 + y * 0.3;
    let lz = z - 9;
    let k = 9;
    let fov = (tall ? 70 : 54) + (f.boost > 0 ? 13 : 0) + Math.min(6, f.v * 0.12);

    const show = g.t < -1.2 && !g.winner;
    const faced = this.faced = f.quiz || (f.out && f.me && !g.winner) || g.winner === f;
    if (show) {
      // A look at your own face before you turn your back on it.
      const a = Math.min(1, Math.max(0, (g.t + 3) / 1.8));
      const e = a * a * (3 - 2 * a);
      const ang = Math.PI * (1 - e) + (1 - e) * Math.sin(this.time * 0.5) * 0.35;
      const R = 4 + e * 2.6;
      tx = x + Math.sin(ang) * R; tz = z + Math.cos(ang) * R; ty = 1.9 + e * 2.4;
      lx = x; ly = 1.35; lz = z - e * 9; k = 6; fov = tall ? 58 + e * 12 : 44 + e * 10;
    } else if (faced) {
      const ang = g.winner === f ? this.time * 0.5 + Math.PI : Math.PI + 0.42 + Math.sin(this.time * 0.6) * 0.12;
      const R = tall ? 6.4 : 5.4;
      tx = x + Math.sin(ang) * R; tz = z + Math.cos(ang) * R; ty = 2.15;
      lx = x; ly = tall ? 0.75 : 1.2; lz = z + (g.winner === f ? 0 : 0.7); k = 7; fov = tall ? 62 : 46;
    } else {
      const gap = f.d - f.chaser;
      if (gap < 11) { const p = 1 - gap / 11; ty += p * 1.9; tz += p * 0.8; lz += p * 3; }
    }
    if (!c.ready || Math.abs(tz - c.z) > 60 || Math.abs(tx - c.x) > 60) Object.assign(c, { x: tx, y: ty, z: tz, lx, ly, lz, ready: true });
    const s = 1 - Math.exp(-dt * k);
    c.x += (tx - c.x) * s; c.y += (ty - c.y) * s; c.lx += (lx - c.lx) * s; c.ly += (ly - c.ly) * s;
    // Forward motion is followed exactly, or speed would feel like lag.
    const run = f.v * dt;
    c.z += -run + (tz - (c.z - run)) * s; c.lz += -run + (lz - (c.lz - run)) * s;
    c.fov += (fov - c.fov) * Math.min(1, dt * 5);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const q = this.shake * this.shake * 0.35;
    this.camera.position.set(c.x + (Math.random() - 0.5) * q, c.y + (Math.random() - 0.5) * q, c.z);
    this.camera.fov = c.fov;
    this.camera.up.set(Math.sin(this.time * 1.3) * (f.drink > 0 ? 0.12 : f.trip > 0 ? 0.09 : 0) - (xOf(f.track, g.street.tracks) - f.x) * 0.012, 1, 0);
    this.camera.lookAt(c.lx, c.ly, c.lz);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    this.sky.position.copy(this.camera.position);
    this.skyline.position.set(c.x * 0.94 + 6, -17, c.z - 300);
    this.sun.target.position.set(x, 0, z - 9);
    this.sun.position.set(x - 15, 26, z - 34);
  }

  /** Looking them in the face, from up the street. */
  private faced = false;
  /** How far behind the camera anybody is still drawn: a long way, when it is looking back down the street. */
  private rear(usual: number) {
    return this.cam.lz > this.cam.z ? 30 : usual;
  }
  /** What has dropped out of the way of the camera, and how far down it is. */
  private sunk = new Map<number, number>();
  private sunkFor: Runner | null = null;
  /** Nothing may stand between a face and the camera, least of all a tram with the camera inside it. */
  private clearView(f: Runner, dt: number) {
    if (this.sunkFor !== f) { this.sunkFor = f; this.sunk.clear(); }
    const c = this.cam;
    for (const [id, y] of this.sunk) this.sunk.set(id, y + dt * 16);
    if (!this.faced) return;
    const [x, , z] = this.at(f);
    // Still running: whatever is coming up has to go in good time.
    const ahead = 1.2 + f.v * 0.7;
    const near = Math.min(z, c.z) - ahead, far = Math.max(z, c.z) + 1.2;
    const left = Math.min(x, c.x) - 1.7, right = Math.max(x, c.x) + 1.7;
    for (const e of this.g.street.window(-far - 16, -near + 16)) {
      if (this.sunk.has(e.id) || !SOLID.has(e.kind)) continue;
      const ez = -entZ(e, this.g.t), ex = xOf(e.track, this.g.street.tracks);
      if (ez + e.half > near && ez - e.half < far && ex > left && ex < right) this.sunk.set(e.id, 0);
    }
  }

  private tint = new THREE.Color();
  private placeStreet() {
    const base = -this.cam.z;
    const half = this.wide / 2;
    this.road.position.z = -(Math.floor(base / STONES) * STONES + 58);
    (this.road.material as THREE.MeshStandardMaterial).color.lerp(this.tint.set(QUARTERS[quarterAt(base + 20)].tint), 0.02);
    const all = ["median", "garland", "gate", "house", "sign"];
    all.forEach((k) => this.pools[k].forEach((p) => p.begin()));
    const spans = Math.max(1, Math.round(this.wide / 8.6));
    const span = this.wide / spans;
    for (let i = Math.floor((base - 26) / MEDIAN); i * MEDIAN < base + AHEAD + 20; i += 1) {
      for (const side of [0, 1]) this.pools.median[(((i + side) % 3) + 3) % 3].put((side ? 1 : -1) * (half + 0.72), 0, -i * MEDIAN);
      for (const row of [0, 1]) for (let l = 0; l < spans; l += 1) {
        this.pools.garland[(((i + l + row) % 2) + 2) % 2].put((l + 0.5) * span - half, 0, -(i * MEDIAN + 6.5 + row * 13), span / 8.6, 0, 0, 0, undefined, 1);
      }
    }
    for (let i = Math.max(1, Math.floor((base - 10) / DISTRICT)); i * DISTRICT < base + AHEAD; i += 1) {
      // The biryani has an arch of its own.
      if (Math.abs(i * DISTRICT - FINISH) > 30) this.pools.gate[0].put(0, 0, -i * DISTRICT);
      this.pools.sign[i % 3 === 0 ? 12 : (i * 5) % SIGNS.length].put(0, 8.95 + (this.wide - 7.2) * 0.12, -i * DISTRICT + 0.95, 1.5);
    }
    this.finish.visible = base < FINISH + 40 && base + AHEAD > FINISH;
    const kerb = half + 1.55;
    for (let i = Math.floor((base - 20) / HOUSE); i * HOUSE < base + AHEAD + 8; i += 1) {
      for (const side of [0, 1]) {
        const h = Math.floor(rng(i * 2 + side + 9001)() * 1e6);
        const x = side ? kerb : -kerb;
        const ry = side ? -Math.PI / 2 : Math.PI / 2;
        const z = -(i + 0.5) * HOUSE;
        this.pools.house[(((i * 3 + side * 5) % 8) + 8) % 8].put(x, 0, z, 1, 0, ry);
        this.pools.sign[h % SIGNS.length].put(x + (side ? -0.28 : 0.28), 3.75, z, 1, 0, ry);
        // And one hung out over the pavement, where you can read it coming.
        if (h % 2) this.pools.sign[(h >> 3) % SIGNS.length].put(x + (side ? -1.6 : 1.6), 5.6, z + 4.2, 0.62);
      }
    }
    all.forEach((k) => this.pools[k].forEach((p) => p.end()));
  }

  private placeEnts(f: Runner, dt: number) {
    this.clearView(f, dt);
    const g = this.g;
    const kinds = ["jump", "slide", "block", "crate", "gas", "plate", "pad", "halo"];
    kinds.forEach((k) => this.pools[k].forEach((p) => p.begin()));
    this.icons.forEach((p) => p.begin());
    const base = Math.max(0, -this.cam.z);
    const good = this.good;
    const bad = this.bad;
    const blue = this.blue;
    const T = g.street.tracks;
    {
      for (const e of g.street.window(base - 10, base + AHEAD)) {
        // What I have taken is gone for me. There is another for whoever comes next.
        if (f.me && g.gone.has(e.id)) continue;
        const soft = e.kind === "plate" || e.kind === "pick" || e.kind === "crate" || e.kind === "pad";
        if (!f.me && soft && e.z < f.d + 0.5) continue;
        const z = -entZ(e, g.t);
        const x = xOf(e.track, T);
        const down = this.sunk.get(e.id) ?? 0;
        if (e.kind === "jump" || e.kind === "slide" || e.kind === "block") { if (down < 6) this.pools[e.kind][e.look].put(x, -down, z); }
        else if (e.kind === "plate") this.pools.plate[0].put(x, 0.75 + Math.sin(this.time * 4 + e.z) * 0.12, z, 1, 0.5, this.time * 2.4 + e.z);
        else if (e.kind === "crate" || e.kind === "gas") this.pools[e.kind][0].put(x, -down, z, 1, 0, e.kind === "crate" ? ((e.id * 7) % 5) * 0.06 - 0.12 : 0);
        else if (e.kind === "pad") this.pools.pad[0].put(x, 0, z);
        else if (e.item) {
          const kind = ITEMS[e.item].kind;
          const jig = kind === "bad" ? Math.sin(this.time * 9 + e.id) * 0.13 : 0;
          this.icons.get(e.item)!.put(x, 1.3 + Math.sin(this.time * 3 + e.id) * 0.14, z, 1.06 + Math.sin(this.time * 5 + e.id) * 0.05, 0, kind === "bad" ? 0 : Math.sin(this.time * 1.8 + e.id) * 0.45, jig);
          this.pools.halo[0].put(x, 0, z, 1 + Math.sin(this.time * 6) * 0.07, 0, 0, 0, kind === "bad" ? bad : kind === "good" ? good : blue);
        }
      }
    }
    // Where something thrown at me is about to land.
    for (const fl of g.incoming) {
      if (!ITEMS[fl.item].dodge || !g.me) continue;
      const p = (g.t - fl.t0) / DUR.flight;
      const s = 2.3 - p * 1.2;
      this.pools.halo[0].put(xOf(fl.track, T), 0.02, -(g.me.d + (1 - p) * g.me.v * DUR.flight * 0.55), s, 0, this.time * 4, 0, bad);
    }
    const aim = g.me && !g.me.out && f === g.me && g.items.length ? g.aim : null;
    if (aim) this.pools.halo[0].put(aim.x, 0.04, -aim.d, 1.4, 0, this.time * 2, 0, blue);
    [...kinds].forEach((k) => this.pools[k].forEach((p) => p.end()));
  }
  private good = new THREE.Color(0x4dff7a);
  private bad = new THREE.Color(0xff2040);
  private blue = new THREE.Color(0x35d5ff);

  private placePeople(dt: number) {
    const g = this.g;
    g.runners.forEach((r, i) => {
      const rig = this.rigs[i];
      const [x, y, z] = this.at(r);
      const lean = Math.max(-1, Math.min(1, xOf(r.track, g.street.tracks) - r.x));
      const mode: Pose["mode"] = g.winner === r ? "win" : r.out ? "arrested" : r.quiz ? "caught" : g.t < 0 ? "idle" : r.drink > 0 ? "drink" : r.slide > 0 && r.y < 0.5 ? "slide" : "run";
      const spin = r.spin > 0 ? (1 - r.spin / DUR.spin) * Math.PI * 4 : r.slip > 0 ? r.slip * Math.PI * 4 : 0;
      setPose(rig, { mode, stride: r.stride, air: r.y, spin, stumble: r.stumble, lean, smoking: r.smoke > 0, pace: r.v, time: this.time, mood: g.mood(r), talk: r.quiz || g.winner === r, rise: arc(r.y, r.vy, GRAVITY), limp: this.limpOf(r) }, dt);
      rig.root.position.set(x, y + (rig.root.userData.y ?? 0), z);
      if (!r.spin && !r.slip) rig.root.rotation.y = -lean * 0.35;
      if (rig.root.visible || i < 4) moveBody(rig);
      // Blinks while he cannot be hurt again.
      rig.root.visible = !(r.me && g.safe > 0 && r.drink <= 0 && !r.quiz && g.t > 0 && Math.sin(this.time * 26) > 0.75) && z < this.cam.z + this.rear(2) && z > this.cam.z - AHEAD;

      const orb = this.shields[i];
      orb.visible = r.shield && !r.out;
      orb.position.set(x, y + 1.05, z);
      orb.scale.setScalar(1 + Math.sin(this.time * 5) * 0.03);

      if (rig.vibe) {
        rig.vibe.group.visible = !(r.out && rig.look.aura);
        rig.vibe.tick(this.time, Math.min(1.1, r.v * 0.05), rig.look.tall * SCALE);
      }
      if (r.boost > 0 && Math.random() < dt * 90) this.puff(x + (Math.random() - 0.5) * 0.5, y + 0.2 + Math.random() * 0.5, z + 0.5, [0xff5a1f, 0xffc12e, 0xff2f4d][Math.floor(Math.random() * 3)], 0.95, 0.4, [0, 1.2, -r.v * 0.45], -0.6);
      if (r.trip > 0 && Math.random() < dt * 14) this.puff(x, y + 1.9, z, [0x9dff8a, 0xc58bff, 0x6affd8][Math.floor(Math.random() * 3)], 0.7, 1, [(Math.random() - 0.5) * 2, 1.6, -r.v * 0.8]);
      if (r.smoke > 0 && Math.random() < dt * 70) this.puff(x + 0.1, y + 1.75, z - 0.6, 0xc9ffc0, 0.6, 0.9, [(Math.random() - 0.5) * 2, 1, -r.v - 7], 2.6);
      if (r.v > 8 && r.y <= 0 && !r.out && Math.random() < dt * 14) this.puff(x + (Math.random() - 0.5) * 0.4, 0.12, z + 0.3, 0xc9a59b, 0.45, 0.4, [0, 0.8, -r.v * 0.2]);
    });
    this.placeCops(dt);
  }

  /** A crash takes their legs from under them for a moment; being caught, a little longer. */
  private limpOf(r: Runner) {
    if (r.y > 0.05 || this.g.winner === r) return 0;
    if (r.out) return Math.max(0, 0.96 - Math.max(0, this.time - (this.fellAt.get(r.id) ?? -9) - 0.9) * 2.2);
    return r.stumble > 0.12 && r.stumble <= DUR.stumble ? 0.78 * Math.min(1, (r.stumble - 0.12) / 0.3) : 0;
  }
  private fellAt = new Map<string, number>();
  private knock(r: Runner, part: "head" | "chest" | "hips", x: number, z: number, power: number) {
    const i = this.g.runners.indexOf(r);
    if (i >= 0) bodyOf(this.rigs[i]).hit(part, new THREE.Vector3(x, 0, z).normalize(), power);
  }

  private placeCops(dt: number) {
    const g = this.g;
    const f = g.focus;
    const gapOf = (r: Runner) => (r.out ? 0.95 : r.d - r.chaser);
    const wanted = g.runners
      .filter((r) => g.t > 0 && g.winner !== r && -r.d < this.cam.z + this.rear(3) && -r.d > this.cam.z - 90 && gapOf(r) < (r === f ? 70 : 14))
      .sort((a, b) => Number(b === f) - Number(a === f) || Number(b.quiz) - Number(a.quiz) || Math.abs(a.d - f.d) - Math.abs(b.d - f.d))
      .slice(0, this.cops.length);
    for (const id of this.beat.keys()) if (!wanted.some((r) => r.id === id)) this.beat.delete(id);
    this.cops.forEach((c) => { c.root.visible = false; });
    for (const r of wanted) {
      let i = this.beat.get(r.id);
      const fresh = i === undefined;
      if (i === undefined) {
        i = this.cops.findIndex((_, k) => ![...this.beat.values()].includes(k));
        this.beat.set(r.id, i);
      }
      const cop = this.cops[i];
      const gap = gapOf(r);
      const held = r.quiz || r.out;
      cop.root.visible = true;
      setPose(cop, { mode: held ? "idle" : "run", stride: this.time * 15, pace: 20, air: 0, spin: 0, stumble: 0, lean: 0, smoking: false, time: this.time, mood: r.out ? "proud" : "fierce", talk: held && !r.out }, dt);
      const to = r.x + (held ? 0.62 : gap < 9 ? 0.55 : 0);
      cop.root.position.x = fresh ? to : cop.root.position.x + (to - cop.root.position.x) * Math.min(1, dt * 5);
      cop.root.position.y = 0;
      cop.root.position.z = -r.d + Math.max(held ? 0.85 : 0.9, gap);
      moveBody(cop);
      this.beams[i].visible = !held;
    }
  }

  private placeFlights() {
    const g = this.g;
    this.pools.bottle[0].begin();
    for (const f of g.flights) {
      const a = g.byId(f.from);
      const b = g.byId(f.to);
      if (!a || !b || f.done) continue;
      const p = Math.min(1, (g.t - f.t0) / DUR.flight);
      const [ax, , az] = this.at(a);
      const bx = b.me && ITEMS[f.item].dodge ? xOf(f.track, g.street.tracks) : b.x;
      const x = ax + (bx - ax) * p;
      const z = az + (-b.d - 0.6 - az) * p;
      const y = 1.4 + Math.sin(p * Math.PI) * 5 - p * 0.4;
      if (f.item === "beer") this.pools.bottle[0].put(x, y, z, 1.7, this.time * 13, 0, this.time * 6);
      else if (f.item === "smoke") { for (let i = 0; i < 2; i += 1) this.puff(x + (Math.random() - 0.5), y * 0.8 + (Math.random() - 0.5), z, [0x9dff8a, 0xc58bff, 0x6affd8][Math.floor(Math.random() * 3)], 1.3, 0.8, [0, 0.4, -b.v * 0.6], 1.8); }
      else this.icons.get(f.item)!.put(x, y, z, 1, 0, 0, this.time * 9);
    }
    this.pools.bottle[0].end();
    this.icons.forEach((p) => p.end());
  }

  private placeBits(dt: number) {
    const bit = this.pools.bit[0];
    const puff = this.pools.puff[0];
    bit.begin();
    puff.begin();
    this.bits = this.bits.filter((b) => (b.age += dt) < b.life);
    for (const b of this.bits) {
      b.vy -= 22 * dt;
      b.x += b.vx * dt; b.y = Math.max(0.08, b.y + b.vy * dt); b.z += b.vz * dt;
      // Confetti in the lens is just a wall of colour.
      if (b.z < this.cam.z - 3.2 || (this.rear(0) && b.z > this.cam.z + 3.2)) bit.put(b.x, b.y, b.z, b.s * 0.6 * (1 - (b.age / b.life) ** 2), b.age * b.spin, b.age * b.spin * 0.7, 0, b.c);
    }
    this.puffs = this.puffs.filter((b) => (b.age += dt) < b.life);
    for (const b of this.puffs) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const p = b.age / b.life;
      // Swells, then thins away to nothing at both ends of its life.
      puff.put(b.x, b.y, b.z, Math.max(0.01, (b.s + b.grow * b.age) * Math.min(1, p * 6) * (1 - p * p)), 0, 0, b.age * 0.8, b.c);
    }
    bit.end();
    puff.end();
  }

  private v = new THREE.Vector3();
  private placeTags(f: Runner) {
    // What somebody shouts is always shown. Talking to themselves, only the one closest to you, or the street is all words.
    const apart = (r: Runner) => Math.abs(r.d - f.d);
    const close = this.g.runners.filter((r) => r !== f && !r.out).sort((a, b) => apart(a) - apart(b))[0];
    this.g.runners.forEach((r, i) => {
      const { el, dist, say } = this.tags[i];
      const [x, y, z] = this.at(r);
      const look = castOf(r.look);
      const words = r.out ? null : r.saying ? r.saying.text : r !== close ? null : speech(look, this.g.t + 40, r.quiz);
      if (say.textContent !== (words ?? "")) say.textContent = words ?? "";
      say.style.display = "none";
      const v = this.v.set(x, y + look.tall * SCALE + 0.35, z).applyMatrix4(this.camera.matrixWorldInverse);
      const depth = -v.z;
      const near = r !== f && !r.out && this.g.t > 0 && Math.abs(r.d - f.d) < 30;
      const pin = () => {
        // Beside you or just behind: a flag on the edge says which side they are coming up.
        if (!near) return;
        const right = r.x > f.x;
        const gap = Math.round(r.d - f.d);
        el.style.display = "";
        const at = this.size.h * Math.max(0.36, Math.min(0.64, 0.5 - (r.d - f.d) / 90));
        el.style.transform = `translate(${right ? this.size.w - 6 : 58}px,${at.toFixed(0)}px) translate(${right ? "-100%" : "0"},-50%) scale(.85)`;
        el.style.transformOrigin = right ? "right" : "left";
        dist.textContent = right ? `${gap}m ▶` : `◀ ${gap}m`;
      };
      const show = r !== f && !r.out && depth > 2 && depth < 115 && this.g.t > -1;
      el.style.display = show ? "" : "none";
      if (!show && !(words && depth > 1 && depth < 115)) return pin();
      // The same bend the shaders do.
      v.x += depth * depth * bend.value.x;
      v.y -= depth * depth * bend.value.y;
      v.applyMatrix4(this.camera.projectionMatrix);
      const px = (v.x * 0.5 + 0.5) * this.size.w;
      const py = (-v.y * 0.5 + 0.5) * this.size.h;
      if (px < -40 || px > this.size.w + 40) { el.style.display = "none"; return pin(); }
      const s = Math.max(0.62, Math.min(1.05, 16 / depth));
      if (words) {
        say.style.display = "";
        say.style.transform = `translate(${px.toFixed(1)}px,${(py - (show ? 30 * s : 4)).toFixed(1)}px) translate(-50%,-100%) scale(${Math.max(0.7, s).toFixed(2)})`;
      }
      if (!show) return;
      el.style.transformOrigin = "";
      el.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-100%) scale(${s.toFixed(2)})`;
      const gap = Math.round(r.d - f.d);
      dist.textContent = `${gap >= 0 ? "+" : ""}${gap}m`;
    });
  }

  private gone = false;
  dispose() {
    this.gone = true;
    this.off();
    this.tags.forEach((t) => { t.el.remove(); t.say.remove(); });
    this.trash.forEach((t) => t.dispose());
    this.scene.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
    this.icons.forEach((p) => p.mesh.dispose());
    this.paint.dispose();
    this.post.dispose();
    this.mirror.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
