import { early } from "./power";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Mood } from "@/lib/play/race/moods";
import { castOf, SCALE } from "@/lib/play/race/cast";
import { Emotes } from "./emotes";
import { buildRig, moveBody, PICKS, setPose, type Rig } from "./people";

/* The dressing room: one character on a turntable. */

function lights(scene: THREE.Scene) {
  const key = new THREE.DirectionalLight(0xffeedb, 2.1);
  key.position.set(2, 3.6, -4.5);
  const kick = new THREE.DirectionalLight(0xff4fa3, 1.5);
  kick.position.set(5, 2.4, 3.5);
  const cool = new THREE.DirectionalLight(0x3fdfe6, 1.3);
  cool.position.set(-5, 2.4, 3.5);
  scene.add(key, kick, cool);
}

/** Between looking like themselves, they try on a few faces for you. */
const MOODY: (Mood | null)[] = [null, null, "proud", null, "shocked", null, "sassy", null, "sleepy", null, "fierce"];

export class Turntable {
  private r: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
  private env: THREE.WebGLRenderTarget;
  private rig: Rig | null = null;
  private emotes = new Emotes(this.scene);
  private said: string | null = null;
  private face = 0;
  private raf = 0;
  private last = 0;
  private since = 0;
  private angle = 0;
  /** Set by a finger dragging across. */
  push = 0;

  constructor(private canvas: HTMLCanvasElement, private onReady: (id: string, ok: boolean) => void = () => {}, private onSay: (words: string | null) => void = () => {}) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    lights(this.scene);
    const pm = new THREE.PMREMGenerator(this.r);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04);
    pm.dispose();
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.5;
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 0.16, 40), new THREE.MeshStandardMaterial({ color: 0x3a1870, roughness: 0.35 }));
    plinth.position.y = -0.09;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 8, 60), new THREE.MeshBasicMaterial({ color: 0xffe14d }));
    ring.rotation.x = Math.PI / 2;
    this.scene.add(plinth, ring);
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      if (early(now, this.last)) return;
      const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
      this.last = now;
      this.since += dt;
      this.angle += this.push;
      this.push *= 0.9;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const pr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
        this.r.setPixelRatio(pr);
        this.r.setSize(w, h, false);
        this.cam.aspect = w / h;
      }
      // Room for whoever is tallest, hat and all.
      const top = Math.max(2.2, castOf(this.rig?.look.id).tall * SCALE);
      this.cam.position.set(0, top * 0.74, -2.2 * top);
      this.cam.lookAt(0, top * 0.5, 0);
      this.cam.updateProjectionMatrix();
      if (this.rig?.bones) {
        const pick = PICKS[this.rig.look.id];
        const long = pick?.s ?? 0;
        const picked = this.since < long;
        setPose(this.rig, { mode: picked ? "pick" : "idle", stride: 0, air: 0, spin: 0, stumble: 0, lean: 0, smoking: false, time: this.since, mood: picked && pick ? pick.mood : MOODY[Math.floor((this.since - long) / 2.6) % MOODY.length] ?? this.rig.look.rests }, dt);
        this.rig.root.position.y = this.rig.root.userData.y ?? 0;
        // Eased, so the end of an emote is not a jerk.
        const face = picked ? (pick?.face ?? 0) + Math.sin(this.since * 0.6 + 0.6) * (pick?.say ? 0.12 : 0.35) : Math.sin((this.since - long) * 0.6) * 0.5;
        this.face = this.since < 0.1 ? face : this.face + (face - this.face) * (1 - Math.exp(-dt * 5));
        this.rig.root.rotation.y = this.angle + this.face;
        moveBody(this.rig);
        this.emotes.tick(this.rig, this.since, long);
        const line = pick?.say?.find(([a, b]) => this.since >= a && this.since < b)?.[2] ?? (picked && pick?.say ? "" : null);
        if (line !== this.said) { this.said = line; this.onSay(line); }
      }
      this.rig?.vibe?.tick(this.since + 3, 0, this.rig.look.tall * SCALE);
      this.r.render(this.scene, this.cam);
    };
    this.raf = requestAnimationFrame(loop);
  }

  show(id: string) {
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
    }
    const look = castOf(id);
    const rig = buildRig(look, { fine: true });
    this.rig = rig;
    this.scene.add(rig.root);
    rig.ready.then(() => { if (this.rig === rig) { this.since = 0; this.onReady(id, true); } }, () => { if (this.rig === rig) this.onReady(id, false); });
    this.since = 0;
    this.angle = 0;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.rig?.dispose();
    this.emotes.dispose();
    this.env.dispose();
    this.r.dispose();
    // A phone needs this memory back before the game starts. In development React
    // may hand the same canvas straight back, so only one that has left the page is let go.
    const { r, canvas } = this;
    setTimeout(() => { if (!canvas.isConnected) r.forceContextLoss(); }, 0);
  }
}
