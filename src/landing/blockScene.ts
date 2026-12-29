import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { chapterAlpha, ease, focusAt, HERO_END, timeline, WEEKS, type Moment } from './timeline.ts';
import { HERO_PITCH, type Block, type Frame, type Label, type Story, type Tone } from './story.ts';

const DARK: Record<Tone, string> = {
  idle: '#252f4a',
  near: '#5a6c96',
  short: '#ff6426',
  ok: '#8b9bbf',
  sitting: '#4a78ff',
  pick: '#f4f6f9',
  faint: '#182135',
};
const LIGHT: Record<Tone, string> = {
  idle: '#c6cfdd',
  near: '#b4bfd1',
  short: '#e8501a',
  ok: '#a7b2c2',
  sitting: '#2f5bd8',
  pick: '#101b2d',
  faint: '#e2e6ed',
};
const GLOW: Partial<Record<Tone, number>> = { short: 0.55, pick: 0.45, sitting: 0.2 };
const BACKGROUND = ['#0b1120', '#eceff2'];
const RADIUS = 0.07;
const BEAM_HEIGHT = 13;

/** The opening, in seconds: the sweep down the aisles, then the lights. */
const INTRO = 4.2;
const SWEEP_START = 0.45;
const SWEEP_SPAN = 2;
const IGNITE_START = 2.1;
const IGNITE_SPAN = 1.5;
/** Weeks the hero moves per second while the button is held, and when it is let go. */
const WEEKS_PER_SECOND = 3.6;
const REWIND_PER_SECOND = 10;

export interface SceneState {
  moment: Moment;
  light: number;
  background: string;
  /** Products the scan has reached. */
  read: number;
  /** Products lit as running out, or sold out while time is passing. */
  hot: number;
  /** Weeks the hero has been fast-forwarded. */
  week: number;
  /** How far the product code has narrowed, 0 to 4. */
  focus: number;
  /** The opening has started drawing. */
  live: boolean;
}

export interface SceneOptions {
  host: HTMLElement;
  labels: HTMLElement;
  story: Story;
  reduced: boolean;
  onFrame: (state: SceneState) => void;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const noise = (i: number) => {
  const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
};

function softDot(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const fill = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  fill.addColorStop(0, 'rgba(255,255,255,1)');
  fill.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  fill.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fill;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Two crossed upright planes, one unit tall, standing on y = 0. */
function beamGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const h = 0.5;
  // prettier-ignore
  const pos = [
    -h, 0, 0,  h, 0, 0,  h, 1, 0,  -h, 1, 0,
    0, 0, -h,  0, 0, h,  0, 1, h,  0, 1, -h,
  ];
  const uv = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}

interface Shot {
  target: THREE.Vector3;
  az: number;
  el: number;
  fov: number;
  fog: number;
  distance: number;
  offX: number;
  offY: number;
}

export function createBlockScene({ host, labels, story, reduced, onFrame }: SceneOptions) {
  const n = story.skus.length;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setClearColor(0x000000, 0);
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(BACKGROUND[0], 0.01);
  const camera = new THREE.PerspectiveCamera(26, 1, 1, 2000);
  const hemi = new THREE.HemisphereLight('#ffffff', '#56627c', 1.9);
  const sun = new THREE.DirectionalLight('#ffffff', 2.1);
  sun.position.set(-6, 14, 9);
  const rim = new THREE.DirectionalLight('#9db4ff', 0.7);
  rim.position.set(12, 5, -8);
  scene.add(hemi, sun, rim);

  const time = { value: 0 };
  const dark = { value: 1 };

  // ---- blocks. Height is applied in the shader so rounded edges stay crisp when tall. ----
  const geometry = new RoundedBoxGeometry(1, 1, 1, 2, RADIUS);
  const heights = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  const glows = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  geometry.setAttribute('aHeight', heights);
  geometry.setAttribute('aGlow', glows);
  const grow = (shader: { vertexShader: string }) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aHeight;\nattribute float aGlow;\nvarying float vGlow;\nvarying float vBelow;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvGlow = aGlow;\ntransformed.y += sign(position.y) * (aHeight - 1.0) * 0.5;\nvBelow = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;',
      );
  };
  const material = new THREE.MeshStandardMaterial({ roughness: 0.58, metalness: 0.04 });
  material.onBeforeCompile = (shader) => {
    grow(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying float vBelow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;');
  };
  const mesh = new THREE.InstancedMesh(geometry, material, n);
  mesh.frustumCulled = false;

  // The floor shows the blocks upside down, fading with depth. Cheaper than a real reflection.
  const mirrorMaterial = new THREE.MeshStandardMaterial({
    roughness: 0.58,
    metalness: 0.04,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    side: THREE.BackSide,
  });
  mirrorMaterial.onBeforeCompile = (shader) => {
    grow(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying float vBelow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= smoothstep(-6.5, 0.0, vBelow);\n#include <opaque_fragment>');
  };
  const mirror = new THREE.InstancedMesh(geometry, mirrorMaterial, n);
  mirror.frustumCulled = false;
  mirror.renderOrder = 0;

  // Contact shadow under each block, and the light orange blocks spill onto the floor.
  const dot = softDot();
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: dot, color: '#000000', transparent: true, depthWrite: false });
  const spillMaterial = new THREE.MeshBasicMaterial({ map: dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const shadows = new THREE.InstancedMesh(flat, shadowMaterial, n);
  const spill = new THREE.InstancedMesh(flat, spillMaterial, n);
  shadows.frustumCulled = spill.frustumCulled = false;
  shadows.renderOrder = 1;
  spill.renderOrder = 2;

  // ---- columns of light ----
  const beamShape = beamGeometry();
  const beamLevel = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  const beamWhite = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  const beamPhase = new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => noise(i + 11))), 1);
  beamShape.setAttribute('aLevel', beamLevel);
  beamShape.setAttribute('aWhite', beamWhite);
  beamShape.setAttribute('aPhase', beamPhase);
  const beamMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: time, uDark: dark },
    vertexShader: `
      attribute float aLevel; attribute float aWhite; attribute float aPhase;
      varying vec2 vUv; varying float vLevel; varying float vWhite; varying float vPhase;
      void main() {
        vUv = uv; vLevel = aLevel; vWhite = aWhite; vPhase = aPhase;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime; uniform float uDark;
      varying vec2 vUv; varying float vLevel; varying float vWhite; varying float vPhase;
      void main() {
        float side = pow(1.0 - abs(vUv.x * 2.0 - 1.0), 1.7);
        float up = pow(1.0 - vUv.y, 1.8);
        float flick = 0.84 + 0.16 * sin(uTime * 2.3 + vPhase * 6.2832);
        float a = side * up * vLevel * flick * uDark * 0.8;
        vec3 col = mix(vec3(1.0, 0.38, 0.14), vec3(0.86, 0.92, 1.0), vWhite);
        gl_FragColor = vec4(col, a);
      }`,
  });
  const beams = new THREE.InstancedMesh(beamShape, beamMaterial, n);
  beams.frustumCulled = false;
  beams.renderOrder = 4;

  // ---- the stockroom floor, the sheet of light that scans it, and dust in the air ----
  const gridMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uAlpha: { value: 0 }, uPitch: { value: HERO_PITCH } },
    vertexShader: `varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float uAlpha; uniform float uPitch; varying vec3 vWorld;
      void main() {
        vec2 q = vec2(vWorld.x, vWorld.z + uPitch * 0.5) / uPitch;
        vec2 g = abs(fract(q - 0.5) - 0.5) / max(fwidth(q), vec2(0.0001));
        float line = 1.0 - min(min(g.x, g.y), 1.0);
        float fade = smoothstep(38.0, 5.0, length(vWorld.xz * vec2(0.75, 1.25)));
        gl_FragColor = vec4(vec3(0.36, 0.5, 0.86), line * fade * uAlpha * 0.5);
      }`,
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), gridMaterial);
  grid.position.y = 0.004;
  grid.renderOrder = 3;

  const sheetMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uAlpha: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uAlpha; varying vec2 vUv;
      void main() {
        float edge = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
        float body = pow(1.0 - vUv.y, 2.6) * 0.5;
        float foot = smoothstep(0.045, 0.0, vUv.y) * 1.4;
        gl_FragColor = vec4(vec3(0.55, 0.76, 1.0), (body + foot) * edge * uAlpha);
      }`,
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(90, 8).translate(0, 4, 0), sheetMaterial);
  sheet.renderOrder = 5;
  sheet.visible = false;

  const DUST = 460;
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      Array.from({ length: DUST * 3 }, (_, i) => (i % 3 === 0 ? (noise(i) - 0.5) * 80 : i % 3 === 1 ? noise(i + 5) * 16 : (noise(i + 9) - 0.5) * 44)),
      3,
    ),
  );
  dustGeometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(Array.from({ length: DUST }, (_, i) => noise(i * 7 + 3)), 1));
  const dustMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: time, uPx: { value: renderer.getPixelRatio() }, uAlpha: { value: 0 } },
    vertexShader: `
      attribute float aSeed; uniform float uTime; uniform float uPx; varying float vSeed; varying float vFade;
      void main() {
        vec3 p = position;
        p.y = mod(p.y + uTime * (0.22 + aSeed * 0.35), 16.0);
        p.x += sin(uTime * 0.3 + aSeed * 20.0) * 0.7;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.6 + aSeed * 3.2) * uPx * (70.0 / -mv.z);
        vSeed = aSeed; vFade = smoothstep(0.0, 2.5, p.y) * smoothstep(16.0, 11.0, p.y);
      }`,
    fragmentShader: `
      uniform float uAlpha; varying float vSeed; varying float vFade;
      void main() {
        float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
        vec3 col = mix(vec3(0.62, 0.72, 1.0), vec3(1.0, 0.52, 0.28), step(0.87, vSeed));
        gl_FragColor = vec4(col, a * vFade * uAlpha * 0.6);
      }`,
  });
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  dust.frustumCulled = false;
  dust.renderOrder = 6;

  scene.add(mirror, shadows, spill, grid, mesh, beams, sheet, dust);

  const tones = (list: Record<Tone, string>) =>
    Object.fromEntries(Object.entries(list).map(([k, v]) => [k, new THREE.Color(v)])) as Record<Tone, THREE.Color>;
  const palette = { dark: tones(DARK), light: tones(LIGHT) };
  const bg = BACKGROUND.map((c) => new THREE.Color(c));
  const shadeColour = new THREE.Color('#aebdf0');

  // Labels are shared between frames that use the same list, so they do not blink between chapters.
  const lists = new Map<Label[], HTMLElement[]>();
  const tag = (set: Label[]) => {
    if (lists.has(set)) return;
    lists.set(
      set,
      set.map((l) => {
        const el = document.createElement('span');
        el.className = l.above ? 'story-tag story-tag-above' : 'story-tag';
        const strong = document.createElement('b');
        strong.textContent = l.text;
        el.append(strong);
        if (l.sub) {
          const sub = document.createElement('i');
          sub.textContent = l.sub;
          el.append(sub);
        }
        labels.append(el);
        return el;
      }),
    );
  };
  story.frames.forEach((f) => {
    tag(f.labels);
    if (f.extras) tag(f.extras);
  });
  const frameHas = (f: Frame, set: Label[]) => f.labels === set || f.extras === set;

  let W = 1;
  let H = 1;
  let shots: Shot[] = [];
  /** Where the camera ends up once the code has narrowed to one product's style. */
  let zoomShot: Shot | null = null;
  const blended: Shot[] = [0, 1].map(() => ({ target: new THREE.Vector3(), az: 0, el: 0, fov: 0, fog: 0, distance: 0, offX: 0, offY: 0 }));

  /** Camera that makes one frame's blocks fill its part of the screen. */
  function fit(frame: Frame, index: number, subset?: (b: Block) => boolean, within?: Frame['view']['rect']): Shot {
    const narrow = W / H < 0.85;
    const rect: Frame['view']['rect'] =
      within ?? (narrow ? (index === 0 ? [-0.9, 0.34, 1.9, 1.25] : [0.02, 0.52, 0.98, 0.95]) : frame.view.rect);
    const az = narrow ? frame.view.az * 0.55 : frame.view.az;
    const el = narrow ? Math.min(1.05, frame.view.el + (index === 0 ? 0.12 : 0.14)) : frame.view.el;
    const fov = frame.view.fov ?? 26;
    const points: THREE.Vector3[] = [];
    for (const b of frame.blocks) {
      if (b.tone === 'faint' || b.s === 0 || (subset && !subset(b))) continue;
      for (const dx of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) for (const dy of [0, b.h])
        points.push(new THREE.Vector3(b.x + dx, b.y + dy, b.z + dz));
    }
    const box = new THREE.Box3().setFromPoints(points);
    const target = box.getCenter(new THREE.Vector3());
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const probe = new THREE.PerspectiveCamera(fov, W / H, 1, 2000);
    const v = new THREE.Vector3();
    // Start from a camera that roughly holds the whole box, then refine: close up, perspective is not linear.
    let distance = (box.getSize(new THREE.Vector3()).length() / (2 * Math.tan((fov * Math.PI) / 360))) * 1.1;
    let cx = 0;
    let cy = 0;
    for (let pass = 0; pass < 9; pass++) {
      probe.position.copy(target).addScaledVector(dir, distance);
      probe.lookAt(target);
      probe.updateMatrixWorld();
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of points) {
        v.copy(p).project(probe);
        minX = Math.min(minX, v.x);
        maxX = Math.max(maxX, v.x);
        minY = Math.min(minY, v.y);
        maxY = Math.max(maxY, v.y);
      }
      cx = (minX + maxX) / 2;
      cy = (minY + maxY) / 2;
      // The last pass only measures, so the offsets below belong to the distance actually used.
      if (pass < 8) distance *= Math.max((maxX - minX) / 2 / (rect[2] - rect[0]), (maxY - minY) / 2 / (rect[3] - rect[1]));
    }
    return {
      target,
      az,
      el,
      fov,
      fog: frame.view.fog ?? 0.22,
      distance,
      offX: ((cx + 1) / 2) * W - ((rect[0] + rect[2]) / 2) * W,
      offY: ((1 - cy) / 2) * H - ((rect[1] + rect[3]) / 2) * H,
    };
  }

  const narrow = () => W / H < 0.85;

  function resize() {
    W = host.clientWidth || 1;
    H = host.clientHeight || 1;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    shots = story.frames.map((f, i) => fit(f, i));
    zoomShot = fit(story.frames[1], 1, (b) => (b.shade ?? 0) >= 0.5, narrow() ? [0.04, 0.58, 0.96, 0.95] : [0.36, 0.26, 0.98, 0.9]);
    request();
  }

  // ---- the opening: a scan from the front of the room to the back ----
  const heroAt = story.frames[0].blocks;
  const zs = heroAt.map((b) => b.z);
  const zNear = Math.max(...zs);
  const zFar = Math.min(...zs);
  const sweepOf = heroAt.map((b) => (zNear - b.z) / (zNear - zFar));
  const ignitionRank = new Map(
    heroAt
      .map((b, i) => ({ b, i }))
      .filter((x) => x.b.tone === 'short')
      .sort((p, q) => p.b.x + p.b.z * 0.4 - (q.b.x + q.b.z * 0.4))
      .map((x, rank, all) => [x.i, rank / all.length] as const),
  );

  // ---- animation state ----
  let goal = 0;
  let u = 0;
  let clock = 0;
  let introAt = reduced ? INTRO : 0;
  let heroWeek = 0;
  let heroGoal = 0;
  let aheadKey = -1;
  let aheadBlocks: Block[] = story.frames[3].blocks;
  let heroKey = -1;
  let heroBlocks: Block[] = heroAt;
  let focusKey = -1;
  let focusBlocks: Block[] = story.frames[1].blocks;
  let drawn = false;
  const pointer = new THREE.Vector2();
  const drift = new THREE.Vector2();
  const current: Block[] = heroAt.map((b) => ({ ...b }));
  const dummy = new THREE.Object3D();
  const colour = new THREE.Color();
  const other = new THREE.Color();
  const hot = new THREE.Color();
  const white = new THREE.Color('#ffffff');
  const fogColour = new THREE.Color();

  const blocksOf = (index: number, week: number, focus: number): Block[] => {
    if (index === 0) {
      const key = Math.round(heroWeek * 20);
      if (key !== heroKey) {
        heroKey = key;
        heroBlocks = story.hero(key / 20);
      }
      return heroBlocks;
    }
    if (index === 1) {
      const key = Math.round(focus * 20);
      if (key !== focusKey) {
        focusKey = key;
        focusBlocks = story.focused(key / 20);
      }
      return focusBlocks;
    }
    if (index === 3) {
      const key = Math.round(week * 20);
      if (key !== aheadKey) {
        aheadKey = key;
        aheadBlocks = story.ahead(key / 20);
      }
      return aheadBlocks;
    }
    return story.frames[index].blocks;
  };

  /** `render: false` only fills the buffers, so shaders can be compiled first. */
  function draw(render = true) {
    const moment = timeline(u);
    if (reduced && moment.a !== moment.b) {
      // No travel: cut from one arrangement to the next.
      const to = moment.t > 0.5 ? moment.b : moment.a;
      moment.a = moment.b = to;
      moment.t = 0;
    }
    const { a, b, t, week } = moment;
    const focus = focusAt(u);
    const from = blocksOf(a, week, focus);
    const to = blocksOf(b, week, focus);
    const lit = mix(story.frames[a].light, story.frames[b].light, t);
    const opening = a === 0 && b === 0 && introAt < INTRO;
    let read = 0;
    let heated = 0;
    hot.copy(palette.dark.short).lerp(palette.light.short, lit);

    for (let i = 0; i < n; i++) {
      const p = from[i];
      const q = to[i];
      // Blocks leave in a wave from left to right rather than all at once.
      const delay = clamp((p.x + 30) / 60) * 0.7 + noise(i) * 0.3;
      const k = a === b ? 0 : ease(clamp(t * 1.45 - delay * 0.45));
      const c = current[i];
      c.x = mix(p.x, q.x, k);
      c.z = mix(p.z, q.z, k);
      c.y = mix(p.y, q.y, k) + Math.sin(Math.PI * k) * (1.5 + noise(i + 7) * 4);
      c.h = mix(p.h, q.h, k);
      c.s = mix(p.s ?? 1, q.s ?? 1, k);

      let toneP = p.tone;
      let heat = mix(p.heat ?? 0, q.heat ?? 0, k);
      let beam = mix(p.beam ?? 0, q.beam ?? 0, k);
      if (opening) {
        // The sheet of light reaches this row; the tower grows behind it.
        const reached = SWEEP_START + sweepOf[i] * SWEEP_SPAN + noise(i + 3) * 0.2;
        const rise = ease(clamp((introAt - reached) / 0.75));
        c.s = introAt >= reached ? 1 : 0;
        c.h = mix(0.14, p.h, rise);
        if (rise >= 1) read++;
        toneP = 'idle';
        const rank = ignitionRank.get(i);
        const on = rank === undefined ? 0 : ease(clamp((introAt - IGNITE_START - rank * IGNITE_SPAN) / 0.5));
        heat = on;
        beam = on;
        if (on >= 0.999) heated++;
      } else {
        read = n;
        if (heat >= 0.999) heated++;
      }

      colour.copy(palette.dark[toneP]).lerp(palette.light[toneP], lit);
      if (!opening && k > 0) {
        other.copy(palette.dark[q.tone]).lerp(palette.light[q.tone], lit);
        colour.lerp(other, k);
      }
      const shade = mix(p.shade ?? 0, q.shade ?? 0, k);
      if (shade > 0) colour.lerp(shadeColour, shade * (1 - lit));
      if (heat > 0) colour.lerp(hot, heat);
      const tone = k > 0.5 ? q.tone : toneP;
      // Taller columns read a little brighter in the dark.
      if (tone === 'idle' && heat < 0.5) colour.lerp(white, clamp((c.h - 0.6) / 6) * 0.24 * (1 - lit));
      c.tone = tone;
      const toneGlow = mix(GLOW[toneP] ?? 0, GLOW[q.tone] ?? 0, k);
      const glow = Math.max(opening ? 0 : toneGlow, heat * 0.6) * (1 - lit);

      dummy.position.set(c.x, c.y + c.h / 2, c.z);
      dummy.scale.set(c.s, c.s ? 1 : 0, c.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, colour);
      dummy.position.y = -(c.y + c.h / 2);
      dummy.scale.y = -dummy.scale.y;
      dummy.updateMatrix();
      mirror.setMatrixAt(i, dummy.matrix);
      mirror.setColorAt(i, colour);
      heights.setX(i, Math.max(c.h, RADIUS * 2));
      glows.setX(i, glow);

      // Airborne blocks leave less of a mark.
      const grounded = clamp(1 - c.y / 3);
      dummy.position.set(c.x + 0.12, 0.01, c.z - 0.08);
      dummy.scale.setScalar(tone === 'faint' ? 0 : 2.1 * grounded * c.s);
      dummy.updateMatrix();
      shadows.setMatrixAt(i, dummy.matrix);

      // Additive light darkens a pale page, so the spill goes out as soon as the lights start up.
      const warmth = Math.max(heat, tone === 'short' && !opening ? 1 : 0) * clamp(1 - lit * 4) * grounded * c.s;
      dummy.position.set(c.x, 0.02, c.z);
      dummy.scale.setScalar(warmth > 0 ? 3.6 : 0);
      dummy.updateMatrix();
      spill.setMatrixAt(i, dummy.matrix);
      spill.setColorAt(i, other.copy(hot).multiplyScalar(warmth * 0.3));

      const strength = Math.max(0, beam);
      dummy.position.set(c.x, c.y + c.h, c.z);
      dummy.scale.set(strength > 0.02 ? 1.5 : 0, BEAM_HEIGHT * (0.3 + 0.7 * strength), strength > 0.02 ? 1.5 : 0);
      dummy.updateMatrix();
      beams.setMatrixAt(i, dummy.matrix);
      beamLevel.setX(i, strength);
      beamWhite.setX(i, mix(p.white ? 1 : 0, q.white ? 1 : 0, k));
    }
    mesh.instanceMatrix.needsUpdate = mirror.instanceMatrix.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = spill.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = mirror.instanceColor!.needsUpdate = spill.instanceColor!.needsUpdate = true;
    heights.needsUpdate = glows.needsUpdate = beamLevel.needsUpdate = beamWhite.needsUpdate = true;

    // Camera: blend between the two shots, with a dolly-in during the opening and a pointer sway.
    // While the code narrows, the camera moves in on the style that holds the product.
    const zoom = ease(clamp((focus - 0.3) / 3.2));
    const shotOf = (index: number, slot: number): Shot => {
      const base = shots[index];
      if (index !== 1 || !zoomShot) return base;
      const out = blended[slot];
      out.target.copy(base.target).lerp(zoomShot.target, zoom);
      out.az = mix(base.az, zoomShot.az, zoom);
      out.el = mix(base.el, zoomShot.el, zoom);
      out.fov = base.fov;
      out.fog = base.fog;
      out.distance = mix(base.distance, zoomShot.distance, zoom);
      out.offX = mix(base.offX, zoomShot.offX, zoom);
      out.offY = mix(base.offY, zoomShot.offY, zoom);
      return out;
    };
    const s = shotOf(a, 0);
    const e = shotOf(b, 1);
    const settle = reduced ? 1 : ease(clamp(introAt / INTRO));
    const early = a === 0 ? 1 - settle : 0;
    const heroness = 1 - clamp(u / 0.9);
    const sway = reduced ? 0 : Math.sin(clock * 0.28) * 0.04 * heroness;
    const az = mix(s.az, e.az, t) + drift.x * (0.045 + 0.1 * heroness) + sway + early * 0.2;
    const el = mix(s.el, e.el, t) - drift.y * (0.025 + 0.035 * heroness) - early * 0.05;
    const distance = mix(s.distance, e.distance, t) * (1 + early * 0.34);
    camera.fov = mix(s.fov, e.fov, t);
    const target = dummy.position.copy(s.target).lerp(e.target, t);
    camera.position.set(
      target.x + Math.sin(az) * Math.cos(el) * distance,
      target.y + Math.sin(el) * distance,
      target.z + Math.cos(az) * Math.cos(el) * distance,
    );
    camera.lookAt(target);
    camera.setViewOffset(W, H, mix(s.offX, e.offX, t), mix(s.offY, e.offY, t), W, H);
    camera.updateMatrixWorld();

    // Atmosphere
    fogColour.copy(bg[0]).lerp(bg[1], lit);
    (scene.fog as THREE.FogExp2).color.copy(fogColour);
    (scene.fog as THREE.FogExp2).density = (mix(s.fog, e.fog, t) / distance) * (1 - lit * 0.9);
    dark.value = 1 - lit;
    gridMaterial.uniforms.uAlpha.value = (1 - lit) * clamp(introAt / 0.9) * clamp(1 - u / 1.3);
    mirrorMaterial.opacity = 0.5 * (1 - lit);
    mirror.visible = lit < 0.995;
    dustMaterial.uniforms.uAlpha.value = (1 - lit) * (reduced ? 0.5 : 1);
    shadowMaterial.opacity = mix(0.5, 0.2, lit);
    hemi.intensity = mix(1.5, 2.1, lit);
    sun.intensity = mix(2.2, 1.9, lit);
    rim.intensity = mix(1.1, 0.25, lit);

    // The sheet of light that scans the room, only while the opening runs.
    const sweeping = opening && introAt > SWEEP_START - 0.1 && introAt < SWEEP_START + SWEEP_SPAN + 0.8;
    sheet.visible = sweeping;
    if (sweeping) {
      const along = clamp((introAt - SWEEP_START) / SWEEP_SPAN);
      sheet.position.set(0, 0, mix(zNear + 1, zFar - 1, along));
      sheetMaterial.uniforms.uAlpha.value = clamp((introAt - SWEEP_START + 0.1) / 0.3) * clamp((SWEEP_START + SWEEP_SPAN + 0.8 - introAt) / 0.8);
    }

    if (render) renderer.render(scene, camera);

    const v = new THREE.Vector3();
    lists.forEach((elements, set) => {
      const both = story.frames[a].labels === set || story.frames[a].extras === set;
      const alpha =
        both && (story.frames[b].labels === set || story.frames[b].extras === set)
          ? 1
          : story.frames.reduce((sum, f, i) => sum + (frameHas(f, set) ? chapterAlpha(moment, i) : 0), 0);
      elements.forEach((el, idx) => {
        el.style.opacity = String(Math.min(1, alpha));
        if (!alpha) return;
        v.set(set[idx].x, set[idx].y, set[idx].z).project(camera);
        el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, ${set[idx].above ? '-100%' : '0'})`;
      });
    });

    if (render) drawn = true;
    onFrame({
      moment,
      light: lit,
      background: `#${fogColour.getHexString()}`,
      read,
      hot: heated,
      week: heroWeek,
      focus,
      live: drawn,
    });
  }

  // ---- render only while something is moving ----
  let frameId = 0;
  let last = 0;
  let visible = true;
  let ready = false;
  let dead = false;

  const inHero = () => goal < HERO_END + 0.05;

  function tick(now: number) {
    frameId = 0;
    if (dead || !ready) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    clock += dt;
    time.value = clock;
    if (!reduced) introAt = Math.min(INTRO + 1, introAt + dt);
    u = reduced ? goal : u + (goal - u) * (1 - Math.exp(-dt * 9));
    if (Math.abs(goal - u) < 0.0015) u = goal;
    drift.lerp(pointer, 1 - Math.exp(-dt * 4));
    if (drift.distanceTo(pointer) < 0.002) drift.copy(pointer);
    // Scrolled away from the hero: whatever was fast-forwarded rewinds.
    const aim = inHero() ? heroGoal : 0;
    if (reduced) heroWeek = aim;
    else heroWeek += Math.max(-REWIND_PER_SECOND * dt, Math.min(WEEKS_PER_SECOND * dt, aim - heroWeek));
    if (Math.abs(aim - heroWeek) < 0.001) heroWeek = aim;
    draw();
    const ambient = !reduced && inHero();
    if (ambient || u !== goal || !drift.equals(pointer) || introAt < INTRO || heroWeek !== aim) request();
    else last = 0;
  }
  function request() {
    if (!frameId && visible && ready && !dead) frameId = requestAnimationFrame(tick);
  }

  const resizer = new ResizeObserver(resize);
  const watcher = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    request();
  });

  resize();
  // Compile the shaders before the first frame so the opening does not stutter.
  draw(false);
  renderer.compileAsync(scene, camera).then(() => {
    if (dead) return renderer.dispose();
    ready = true;
    resizer.observe(host);
    watcher.observe(host);
    request();
  });

  const ray = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  const box = new THREE.Box3();

  return {
    setProgress(value: number) {
      goal = value;
      // Arriving part-way down the page should not replay the whole story.
      if (!ready && value > 0.4) {
        u = value;
        introAt = INTRO;
      }
      request();
    },
    setPointer(x: number, y: number) {
      if (reduced) return;
      pointer.set(x, y);
      request();
    },
    /** Let the weeks pass (true) or rewind (false) on the opening shelf. */
    setHold(on: boolean) {
      heroGoal = on ? WEEKS : 0;
      request();
    },
    /** Index of the product under a point on screen. */
    pick(clientX: number, clientY: number): number | null {
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(
        new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1)),
        camera,
      );
      let best: number | null = null;
      let near = Infinity;
      current.forEach((b, i) => {
        if (b.tone === 'faint' || b.s === 0) return;
        box.min.set(b.x - 0.5, b.y, b.z - 0.5);
        box.max.set(b.x + 0.5, b.y + b.h, b.z + 0.5);
        if (!ray.ray.intersectBox(box, hit)) return;
        const d = hit.distanceTo(ray.ray.origin);
        if (d < near) {
          near = d;
          best = i;
        }
      });
      return best;
    },
    dispose() {
      dead = true;
      cancelAnimationFrame(frameId);
      resizer.disconnect();
      watcher.disconnect();
      lists.forEach((elements) => elements.forEach((el) => el.remove()));
      renderer.domElement.remove();
      geometry.dispose();
      beamShape.dispose();
      dustGeometry.dispose();
      grid.geometry.dispose();
      sheet.geometry.dispose();
      for (const m of [material, mirrorMaterial, shadowMaterial, spillMaterial, beamMaterial, gridMaterial, sheetMaterial, dustMaterial]) m.dispose();
      flat.dispose();
      dot.dispose();
      // While shaders are still compiling, the renderer is disposed when that ends.
      if (ready) renderer.dispose();
    },
  };
}
