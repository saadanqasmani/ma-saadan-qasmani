import { SAMPLES, type Power } from "./power";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

/*
 * What happens to the picture after the street, or the ring, is drawn. In
 * order: ambient occlusion and light shafts read off the depth, fog that lies
 * in the low places, bloom on whatever shines, the grade, and film tone
 * mapping (ACES) over all of it. Both games share it.
 */

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }";

const NOISE = `
  float h13(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
  float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

const DEPTH = `
  uniform sampler2D tDepth; uniform mat4 invProj; uniform vec2 clip;
  float zOf(vec2 uv){ float d = texture2D(tDepth, uv).x; return clip.x*clip.y/((clip.y-clip.x)*d - clip.y); }
  vec3 viewAt(vec2 uv, float z){ vec4 q = invProj*vec4(uv*2.-1., 0., 1.); return q.xyz/q.z*z; }`;

/** Half size. r: how much sky each spot can see. g: light from the sun reaching the lens. b: distance. */
const AIR = `
  varying vec2 vUv; uniform vec2 px; uniform vec3 sun; uniform float aspect, scale, shafts;
  ${DEPTH}
  float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }
  void main(){
    float z = zOf(vUv), ao = 0.; vec3 p = viewAt(vUv, z);
    float spin = ign(gl_FragCoord.xy);
    if (-z < 60.) {
      vec3 a = viewAt(vUv+vec2(px.x,0.), zOf(vUv+vec2(px.x,0.)))-p, b = p-viewAt(vUv-vec2(px.x,0.), zOf(vUv-vec2(px.x,0.)));
      vec3 c = viewAt(vUv+vec2(0.,px.y), zOf(vUv+vec2(0.,px.y)))-p, d = p-viewAt(vUv-vec2(0.,px.y), zOf(vUv-vec2(0.,px.y)));
      vec3 n = normalize(cross(abs(a.z)<abs(b.z)?a:b, abs(c.z)<abs(d.z)?c:d));
      float R = .55, r = clamp(R*scale/-z, 2.*px.y, .16);
      for (int i=0;i<9;i++) {
        float t = (float(i)+.5+spin*.6)/9.6, an = float(i)*2.399+spin*6.283;
        vec2 u = vUv + vec2(cos(an)/aspect, sin(an))*r*t;
        vec3 v = viewAt(u, zOf(u))-p; float l = dot(v,v);
        ao += max(0., dot(v,n) - .025*(1.-z*.05))/(l+.02) * smoothstep(R*R*2.2, 0., l);
      }
      ao = min(1., ao*.24) * smoothstep(60., 34., -z);
    }
    float g = 0.;
    if (shafts > .001 && sun.z > 0.) {
      vec2 d = (sun.xy - vUv)/15., u = vUv + d*spin; float k = 1.;
      for (int i=0;i<15;i++) { vec2 q=(u-sun.xy)*vec2(aspect,1.); g += step(.9999, texture2D(tDepth, clamp(u,0.,1.)).x)*exp(-dot(q,q)*9.)*k; k*=.94; u += d; }
      g *= shafts/10.;
    }
    gl_FragColor = vec4(1.-ao, g, -z, 1.);
  }`;

const MIX = `
  varying vec2 vUv; uniform sampler2D tDiffuse, tAir; uniform vec2 px; uniform mat4 camWorld; uniform vec3 fogC, sunC, sunDir; uniform float time, on, fog, fogTop;
  ${DEPTH}${NOISE}
  void main(){
    vec4 c = texture2D(tDiffuse, vUv);
    if (on < .5) { gl_FragColor = c; return; }
    float raw = texture2D(tDepth, vUv).x, z = -zOf(vUv);
    // The half size answer, spread only over what is at the same distance.
    float ao = 0., g = 0., w = 0.;
    for (int y=-1;y<=2;y++) for (int x=-1;x<=2;x++) { vec3 s = texture2D(tAir, vUv+(vec2(float(x),float(y))-.5)*px).rgb; float k = 1./(.02+abs(s.b-z)/z); ao += s.r*k; g += s.g; w += k; }
    ao /= w; g /= 16.;
    // Shade gathers where light can't reach. Things that shine don't have any.
    float lum = dot(c.rgb, vec3(.3,.6,.1));
    float shade = mix(1., ao, .85*(1.-smoothstep(.7,1.6,lum)));
    c.rgb *= mix(vec3(shade), vec3(1.), .25*c.rgb/(max(lum,.001)*2.));
    if (fog > .001 && raw < .99999) {
      vec3 v = viewAt(vUv, -z), eye = camWorld[3].xyz, p = (camWorld*vec4(v,1.)).xyz, d = p-eye; float L = length(d), sum = 0.;
      d /= L; float far = min(L, 46.), st = far/6., j = fract(52.98*fract(dot(gl_FragCoord.xy, vec2(.0671,.00584))));
      for (int i=0;i<6;i++) { vec3 q = eye + d*(float(i)+j)*st; float low = exp(-max(q.y,0.)/fogTop); if (low>.03) sum += low*smoothstep(.25,.8,n3(q*vec3(.35,.7,.35)+vec3(time*.25,0.,time*.12)))*st; }
      float a = 1.-exp(-sum*fog); float toSun = pow(max(dot(d, sunDir),0.), 5.);
      c.rgb = mix(c.rgb, fogC+sunC*toSun*.7, a);
    }
    c.rgb += sunC*g;
    gl_FragColor = c;
  }`;

/** Draws the scene itself, because the rest need its depth. */
class AirPass extends Pass {
  private shot: THREE.WebGLRenderTarget;
  private half: THREE.WebGLRenderTarget;
  readonly air: THREE.ShaderMaterial;
  readonly mix: THREE.ShaderMaterial;
  private quad = new FullScreenQuad();
  private p = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, readonly sunDir: THREE.Vector3) {
    super();
    this.shot = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(4, 4) });
    this.half = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    const invProj = { value: camera.projectionMatrixInverse };
    const clip = { value: new THREE.Vector2(camera.near, camera.far) };
    const tDepth = { value: this.shot.depthTexture };
    const px = { value: new THREE.Vector2() };
    const flat = { vertexShader: VERT, depthTest: false, depthWrite: false };
    this.air = new THREE.ShaderMaterial({ ...flat, fragmentShader: AIR, uniforms: { tDepth, invProj, clip, px, sun: { value: new THREE.Vector3() }, aspect: { value: 1 }, scale: { value: 1 }, shafts: { value: 0.2 } } });
    this.mix = new THREE.ShaderMaterial({
      ...flat, fragmentShader: MIX,
      uniforms: { tDepth, invProj, clip, px, tDiffuse: { value: this.shot.texture }, tAir: { value: this.half.texture }, camWorld: { value: camera.matrixWorld }, fogC: { value: new THREE.Color(0x7a4468) }, sunC: { value: new THREE.Color(0xff9a50) }, sunDir: { value: sunDir }, time: { value: 0 }, on: { value: 1 }, fog: { value: 0.05 }, fogTop: { value: 1.1 } },
    });
  }
  smooth(n: number) {
    if (this.shot.samples === n) return;
    this.shot.samples = n;
    this.shot.dispose();
  }
  setSize(w: number, h: number) {
    this.shot.setSize(w, h);
    this.half.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.air.uniforms.px.value.set(2 / w, 2 / h);
    this.air.uniforms.aspect.value = w / h;
  }
  render(r: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    r.setRenderTarget(this.shot);
    r.clear();
    r.render(this.scene, this.camera);
    const u = this.air.uniforms;
    if (this.mix.uniforms.on.value > 0.5) {
      this.p.copy(this.sunDir).multiplyScalar(200).add(this.camera.position).project(this.camera);
      u.sun.value.set(this.p.x * 0.5 + 0.5, this.p.y * 0.5 + 0.5, this.p.z < 1 && Math.abs(this.p.x) < 1.6 ? 1 : 0);
      u.scale.value = this.camera.projectionMatrix.elements[5] * 0.5;
      this.quad.material = this.air;
      r.setRenderTarget(this.half);
      this.quad.render(r);
    }
    this.quad.material = this.mix;
    r.setRenderTarget(read);
    this.quad.render(r);
  }
  dispose() {
    this.shot.depthTexture?.dispose();
    this.shot.dispose();
    this.half.dispose();
    this.air.dispose();
    this.mix.dispose();
    this.quad.dispose();
  }
}

type Grade = { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string };

export class Post {
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private air: AirPass;
  readonly grade: ShaderPass;

  constructor(private r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, sunDir: THREE.Vector3, grade: Grade) {
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.02;
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.air = new AirPass(scene, camera, sunDir.clone().normalize());
    this.air.needsSwap = false;
    this.composer.addPass(this.air);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.5, 1.05);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(grade);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }
  get mood() {
    return this.air.mix.uniforms;
  }
  /** How far light spills, and how bright something has to be before it does. */
  spill(strength: number, from: number) { this.bloom.strength = strength; this.bloom.threshold = from; }
  set shafts(v: number) {
    this.air.air.uniforms.shafts.value = v;
  }
  /** 0 keeps the bloom, the grade and the film curve, and lets the rest go. */
  size(w: number, h: number, ratio: number, quality: Power) {
    this.air.smooth(SAMPLES[quality]);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.bloom.setSize((w * ratio) / 2, (h * ratio) / 2);
    this.mood.on.value = quality > 0 ? 1 : 0;
    this.grade.uniforms.aspect.value = w / h;
    if (this.grade.uniforms.px) (this.grade.uniforms.px.value as THREE.Vector2).set(1 / (w * ratio), 1 / (h * ratio));
  }
  render(dt: number, time: number) {
    this.mood.time.value = time;
    this.composer.render(dt);
  }
  dispose() {
    this.air.dispose();
    this.bloom.dispose();
    this.composer.dispose();
  }
}

// Highlights on wet eyes can run past what a half float holds. Nothing needs to be brighter than this.
THREE.ShaderChunk.opaque_fragment = `outgoingLight = min(max(outgoingLight, vec3(0.)), vec3(48.));\n${THREE.ShaderChunk.opaque_fragment}`;

/* --- wet ground ------------------------------------------------------------------------- */

/**
 * A true reflection in flat ground at height zero. The world is stood on its
 * head and drawn through the same camera, so a spot on the ground finds what
 * it mirrors at its own place on the screen, bend and all.
 */
export class Mirror {
  private target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  readonly uniforms = { uMirror: { value: this.target.texture }, uMirrorOn: { value: 0 }, uMirrorRes: { value: new THREE.Vector2(1, 1) }, uWet: { value: 0.5 }, uTime: { value: 0 } };
  on = true;
  size(w: number, h: number, ratio: number, quality: number) {
    this.on = quality > 1;
    this.uniforms.uMirrorRes.value.set(w * ratio, h * ratio);
    this.target.setSize(Math.max(4, Math.round(w * ratio * 0.4)), Math.max(4, Math.round(h * ratio * 0.4)));
  }
  draw(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, sun: THREE.DirectionalLight, hide: THREE.Object3D[]) {
    this.uniforms.uMirrorOn.value = this.on ? 1 : 0;
    if (!this.on) return;
    const seen = hide.map((h) => h.visible);
    hide.forEach((h) => { h.visible = false; });
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    const dark = sun.shadow.intensity;
    sun.shadow.intensity = 0;
    scene.scale.y = -1;
    r.setRenderTarget(this.target);
    r.clear();
    r.render(scene, camera);
    r.setRenderTarget(null);
    scene.scale.y = 1;
    scene.updateMatrixWorld(true);
    sun.shadow.intensity = dark;
    r.shadowMap.autoUpdate = auto;
    hide.forEach((h, i) => { h.visible = seen[i]; });
  }
  dispose() {
    this.target.dispose();
  }
}

/** Teaches a ground material to puddle, to mirror, and (with `caustics`) to catch light off water nearby. */
export function wet(s: THREE.WebGLProgramParametersWithUniforms, m: Mirror, caustics = "0.") {
  Object.assign(s.uniforms, m.uniforms);
  s.vertexShader = "varying vec3 vWp;\n" + s.vertexShader.replace("#include <project_vertex>", "vWp = (modelMatrix * vec4(transformed, 1.)).xyz;\n#include <project_vertex>");
  s.fragmentShader = `varying vec3 vWp; uniform sampler2D uMirror; uniform float uMirrorOn, uWet, uTime; uniform vec2 uMirrorRes; float puddle;
    // One blinding pixel in the mirror must not poison everything averaged with it.
    vec3 seen(vec3 c){ return (c.r >= 0. && c.g >= 0. && c.b >= 0.) ? min(c, vec3(3.)) : vec3(0.); }
    ${NOISE}
    float caustic(vec2 p, float t){ mat2 m = mat2(1.6,1.2,-1.2,1.6); float a = 1.; vec2 q = p; for (int i=0;i<3;i++) { q += vec2(sin(q.y*1.7+t*1.1), cos(q.x*1.5-t*.9))*.55; a = min(a, abs(sin(q.x+t*.3)*cos(q.y-t*.2))+.04*float(i)); q = m*q*.62; } return pow(1.-a, 9.); }
    ` + s.fragmentShader
    .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      puddle = smoothstep(1.-uWet, 1.12-uWet, n3(vWp*vec3(.42,0.,.42)+7.)*.7 + n3(vWp*vec3(1.7,0.,1.7))*.3);
      roughnessFactor = mix(roughnessFactor, .07, puddle);
      diffuseColor.rgb *= 1. - .42*puddle;`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      { vec3 flatN = normalize(vNormal); vec2 rip = vec2(n3(vec3(vWp.xz*5.,uTime*.8)), n3(vec3(vWp.zx*5.,uTime*.8+9.)))-.5; normal = normalize(mix(normal, flatN + vec3(rip.x,rip.y,0.)*.05, puddle)); }`)
    .replace("#include <opaque_fragment>", `
      if (uMirrorOn > .5) {
        vec3 V = normalize(vViewPosition); float f = pow(1.-clamp(dot(V, normalize(vNormal)),0.,1.), 4.);
        vec2 at = gl_FragCoord.xy/uMirrorRes + (normal.xy-normalize(vNormal).xy)*vec2(.09,.05);
        float amount = mix(.28*(1.-roughnessFactor), .85, puddle)*(.22+.78*f);
        outgoingLight = mix(outgoingLight, seen(texture2D(uMirror, at, mix(3.4,.4,puddle)).rgb), amount);
      }
      { float ca = ${caustics}; if (ca > .003) outgoingLight += vec3(.45,.95,.9)*caustic(vWp.xz*1.5, uTime)*ca; }
      #include <opaque_fragment>`);
}

/* --- surfaces ------------------------------------------------------------------------------ */

/** Unevenness worked out on the spot: tone, roughness and a bump, fading before it can shimmer. */
export function grain(s: THREE.WebGLProgramParametersWithUniforms, freq: number, bump: number, tone: number) {
  s.vertexShader = "varying vec3 vLp;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvLp = position;");
  s.fragmentShader = `varying vec3 vLp; float grainH, grainK;\n${NOISE}\n` + s.fragmentShader
    .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      // Gone once it is finer than the screen can show, and not before.
      grainK = 1. - smoothstep(.45, 1.3, length(fwidth(vLp))*${freq.toFixed(1)});
      grainH = n3(vLp*${freq.toFixed(1)})*.6 + n3(vLp*${(freq * 2.7).toFixed(1)}+4.)*.4;
      diffuseColor.rgb *= 1. + (grainH-.5)*${tone.toFixed(3)}*grainK;
      roughnessFactor = clamp(roughnessFactor + (grainH-.5)*.35*grainK, .04, 1.);`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec2 dh = vec2(dFdx(grainH), dFdy(grainH))*${bump.toFixed(5)}*grainK;
        vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
        vec3 g = sign(det)*(dh.x*r1 + dh.y*r2); normal = normalize(abs(det)*normal - clamp(g, -abs(det)*.8, abs(det)*.8)); }`);
}

/**
 * Cloth that hangs off somebody: creases, darker where they are deep, and up
 * close the knit of it. Goes on after `grain`, and borrows its noise.
 */
export function drape(s: THREE.WebGLProgramParametersWithUniforms) {
  s.fragmentShader = s.fragmentShader.replace("void main() {", `float foldH;
    float crease(vec3 p){ vec3 q = p + (vec3(n3(p*.55), n3(p*.55+5.), n3(p*.55+9.))-.5)*2.2; float a = 1.-abs(2.*n3(q*vec3(1.,1.7,1.))-1.); float b = 1.-abs(2.*n3(q*vec3(2.1,3.3,2.1)+3.)-1.); return a*a*.7 + b*b*.3; }
    void main() {`)
    .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      foldH = crease(vLp*6.5);
      diffuseColor.rgb *= .74 + .5*foldH;
      { float w = vLp.y*520., k = 1. - smoothstep(.5, 1.6, fwidth(w)); diffuseColor.rgb *= 1. + .14*k*sin(w)*sin((vLp.x+vLp.z)*520.); }`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec2 dh = vec2(dFdx(foldH), dFdy(foldH))*.02;
        vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
        vec3 g = sign(det)*(dh.x*r1 + dh.y*r2); normal = normalize(abs(det)*normal - clamp(g, -abs(det)*.7, abs(det)*.7)); }`);
}

/** Nobody's skin is one colour: blood near the surface here, a little sallow there, and a shine on the high places. */
export function living(s: THREE.WebGLProgramParametersWithUniforms) {
  s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      { float m = n3(vLp*26.)*.6 + n3(vLp*61.+3.)*.4 - .5; diffuseColor.rgb *= 1. + vec3(.10,-.07,-.09)*m; roughnessFactor = clamp(roughnessFactor - .08 + m*.22, .3, 1.); }`)
    // A sunset makes everybody orange. Skin keeps half of its own colour, or nobody looks like themselves.
    .replace("#include <opaque_fragment>", "{ const vec3 L = vec3(.3,.59,.11); outgoingLight = mix(outgoingLight, diffuseColor.rgb*dot(outgoingLight, L)/max(.02, dot(diffuseColor.rgb, L)), .5); }\n#include <opaque_fragment>");
}

/** Light that goes into skin and comes out redder a little further on, and through an ear from behind. */
export function flesh(s: THREE.WebGLProgramParametersWithUniforms) {
  s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
    #if NUM_DIR_LIGHTS > 0
      vec3 under = vec3(0.); vec3 toEye = normalize(vViewPosition); float thin = 1. - abs(dot(normal, toEye));
      #pragma unroll_loop_start
      for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
        under += directionalLights[ i ].color * (max(0., max(0., (dot(normal, directionalLights[ i ].direction)+.45)/1.45) - max(0., dot(normal, directionalLights[ i ].direction)))*vec3(.62,.2,.11) + pow(max(0., dot(toEye, -directionalLights[ i ].direction)), 3.)*thin*vec3(.7,.16,.06));
      }
      #pragma unroll_loop_end
      reflectedLight.directDiffuse += under*diffuseColor.rgb*RECIPROCAL_PI*1.6;
    #endif`);
}

/* --- your own face ----------------------------------------------------------------------- */

const SELFIE = { size: 96, left: 12, top: 68 };
/** A small round portrait in the corner of the screen: only whatever is on layer 1, seen from in front. */
export class Selfie {
  private target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 });
  private camera = new THREE.PerspectiveCamera(24, 1, 0.1, 12);
  private at = new THREE.Vector3();
  private turn = 0;
  private beat = 0;
  private quad: FullScreenQuad;
  private mat = new THREE.ShaderMaterial({
    vertexShader: VERT, transparent: true, depthTest: false, depthWrite: false, uniforms: { shot: { value: this.target.texture } },
    fragmentShader: `varying vec2 vUv; uniform sampler2D shot;
      void main(){
        vec2 p = vUv*2.-1.; float r = length(p), e = fwidth(r);
        vec4 c = texture2D(shot, vUv);
        vec3 col = mix(mix(vec3(.16,.05,.3), vec3(.75,.24,.42), smoothstep(-1., 1., p.y)), c.rgb, clamp(c.a, 0., 1.));
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.,.88,.3), smoothstep(.89-e, .89, r));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.07,.02,.12), smoothstep(.955-e, .955, r));
        gl_FragColor.a = 1. - smoothstep(1.-e, 1., r);
      }`,
  });
  constructor() {
    this.camera.layers.set(1);
    this.quad = new FullScreenQuad(this.mat);
  }
  draw(r: THREE.WebGLRenderer, scene: THREE.Scene, rig: { root: THREE.Object3D; bones: Record<"head", THREE.Object3D> | null }, size: { w: number; h: number }, quality: number) {
    if (!rig.bones) return;
    const px = Math.round(SELFIE.size * r.getPixelRatio());
    if (this.target.width !== px) this.target.setSize(px, px);
    const auto = r.autoClear, shadows = r.shadowMap.autoUpdate;
    // Every other frame is plenty for something this small.
    this.beat += 1;
    if (this.beat % (quality > 1 ? 1 : 2) === 0 || this.beat < 3) {
      rig.bones.head.getWorldPosition(this.at);
      // Spinning, they come round and round; otherwise the camera runs ahead of them.
      this.turn += (Math.sin(this.beat * 0.011) * 0.3 - this.turn) * 0.1;
      const c = this.camera;
      c.position.set(this.at.x + Math.sin(this.turn) * 1.75, this.at.y + 0.12, this.at.z - Math.cos(this.turn) * 1.75);
      c.lookAt(this.at.x, this.at.y + 0.06, this.at.z);
      r.shadowMap.autoUpdate = false;
      r.setRenderTarget(this.target);
      r.setClearColor(0x000000, 0);
      r.clear();
      const seen = rig.root.visible;
      rig.root.visible = true;
      r.render(scene, c);
      rig.root.visible = seen;
      r.shadowMap.autoUpdate = shadows;
    }
    r.setRenderTarget(null);
    r.autoClear = false;
    r.setViewport(SELFIE.left, size.h - SELFIE.top - SELFIE.size, SELFIE.size, SELFIE.size);
    this.quad.render(r);
    r.setViewport(0, 0, size.w, size.h);
    r.autoClear = auto;
  }
  dispose() {
    this.target.dispose();
    this.mat.dispose();
    this.quad.dispose();
  }
}
