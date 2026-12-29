/**
 * The demand model: an architect's maquette of a colour x size grid.
 * Solid block = units that will sell. Framed lid = the stock line.
 * Orange above the line = demand the stock cannot meet. Blue = far more than needed.
 * Frames are drawn only while something is moving.
 */
import * as THREE from 'three';

export interface SceneCell {
  key: string;
  row: number;
  col: number;
  demand: number;
  covered: number;
  stock: number;
  heavy: boolean;
}

export interface SceneData {
  /** Changes when the grid itself changes, so it is rebuilt. */
  shape: string;
  rows: { label: string; hex: string }[];
  cols: string[];
  cells: SceneCell[];
  /** Units that reach full height. */
  max: number;
}

export interface SceneEvents {
  hover: (key: string | null, x: number, y: number) => void;
  pick: (key: string) => void;
}

const PITCH = 1.2;
const SOLID = 0.6;
const GLASS = 0.86;
const HEIGHT = 3.4;
const INK = 0x101b2d;
const HEAVY = 0x2f5bd8;

interface Column {
  cell: SceneCell;
  group: THREE.Group;
  solid: THREE.Mesh;
  cap: THREE.Mesh;
  lid: THREE.Mesh;
  rim: THREE.LineSegments;
  posts: THREE.LineSegments;
  hit: THREE.Mesh;
  now: { d: number; c: number; s: number };
  to: { d: number; c: number; s: number };
  wait: number;
}

export function createDemandScene(host: HTMLElement, events: SceneEvents, reduced: () => boolean) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  const labels = document.createElement('div');
  labels.className = 'model-labels';
  labels.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement, labels);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb4c0d2, 2.1));
  const sun = new THREE.DirectionalLight(0xfff6ea, 1.5);
  sun.position.set(-5, 11, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 30 });
  scene.add(sun);

  // Shared geometry: unit-height boxes standing on y = 0.
  const box = (side: number) => new THREE.BoxGeometry(side, 1, side).translate(0, 0.5, 0);
  const solidGeo = box(SOLID);
  const capGeo = box(SOLID + 0.004);
  const hitGeo = box(GLASS);
  const lidGeo = new THREE.PlaneGeometry(GLASS, GLASS).rotateX(-Math.PI / 2);
  const rimGeo = new THREE.EdgesGeometry(lidGeo);
  const half = GLASS / 2;
  const postGeo = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-half, half].flatMap((x) => [-half, half].flatMap((z) => [x, 0, z, x, 1, z])),
      3,
    ),
  );

  const solidMat = new THREE.MeshStandardMaterial({ color: 0xbcc8da, roughness: 0.82 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xe8501a, roughness: 0.62, emissive: 0x3a1004 });
  const face = (color: number, opacity: number) =>
    new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const line = (color: number, opacity: number) =>
    new THREE.LineBasicMaterial({ color, opacity, transparent: true, depthWrite: false });
  const faces = { plain: face(INK, 0.045), heavy: face(HEAVY, 0.3) };
  const rims = { plain: line(INK, 0.5), heavy: line(HEAVY, 1), hot: line(INK, 1) };
  const posts = { plain: line(INK, 0.1), heavy: line(HEAVY, 0.4), hot: line(INK, 0.55) };
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.ShadowMaterial({ opacity: 0.1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.34;
  floor.receiveShadow = true;
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(1, 0.32, 1),
    new THREE.MeshStandardMaterial({ color: 0xfbfcfd, roughness: 0.95 }),
  );
  plinth.position.y = -0.17;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  scene.add(floor, plinth);

  let columns: Column[] = [];
  let data: SceneData | null = null;
  let size = { w: 1, d: 1 };
  // A narrow screen gets a squarer, higher view so the model fills the width.
  const narrow = host.clientWidth < 520;
  let azimuth = narrow ? -0.24 : -0.52;
  let elevation = narrow ? 0.8 : 0.6;
  let frame = 0;
  let last = 0;
  // Nothing is drawn until the shaders have compiled off the main thread.
  let compiled = false;
  let dead = false;
  let hovered: Column | null = null;

  const rowZ = (row: number) => (row - (data!.rows.length - 1) / 2) * PITCH;
  const colX = (col: number) => (col - (data!.cols.length - 1) / 2) * PITCH;

  function place() {
    const dist = 30;
    camera.position.set(
      Math.sin(azimuth) * Math.cos(elevation) * dist,
      Math.sin(elevation) * dist,
      Math.cos(azimuth) * Math.cos(elevation) * dist,
    );
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // Fit the whole model, plus room for labels, into the frame.
    const view = camera.matrixWorldInverse;
    const v = new THREE.Vector3();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const x of [-size.w / 2 - 0.25, size.w / 2 + 0.25])
      for (const y of [-0.34, HEIGHT * 0.92])
        for (const z of [-size.d / 2 - 0.25, size.d / 2 + 0.25]) {
          v.set(x, y, z).applyMatrix4(view);
          minX = Math.min(minX, v.x);
          maxX = Math.max(maxX, v.x);
          minY = Math.min(minY, v.y);
          maxY = Math.max(maxY, v.y);
        }
    const W = host.clientWidth || 1;
    const H = host.clientHeight || 1;
    const room = { l: W < 520 ? 58 : 68, r: W < 520 ? 4 : 14, t: 14, b: 34 };
    const scale = Math.max((maxX - minX) / Math.max(1, W - room.l - room.r), (maxY - minY) / Math.max(1, H - room.t - room.b));
    const cx = (minX + maxX) / 2 - ((room.l - room.r) / 2) * scale;
    const cy = (minY + maxY) / 2 - ((room.b - room.t) / 2) * scale;
    camera.left = cx - (W / 2) * scale;
    camera.right = cx + (W / 2) * scale;
    camera.top = cy + (H / 2) * scale;
    camera.bottom = cy - (H / 2) * scale;
    camera.updateProjectionMatrix();
    positionLabels();
  }

  function positionLabels() {
    if (!data) return;
    const W = host.clientWidth;
    const H = host.clientHeight;
    const v = new THREE.Vector3();
    const put = (el: HTMLElement, x: number, y: number, z: number) => {
      v.set(x, y, z).project(camera);
      el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px)`;
    };
    const nodes = labels.children;
    data.rows.forEach((_, i) => put(nodes[i] as HTMLElement, -size.w / 2 - 0.12, 0, rowZ(i)));
    data.cols.forEach((_, i) => put(nodes[data!.rows.length + i] as HTMLElement, colX(i), 0, size.d / 2 + 0.14));
  }

  function apply(c: Column) {
    const k = HEIGHT / (data!.max || 1);
    const { d, c: covered, s } = c.now;
    const solidH = covered * k;
    const capH = Math.max(0, d - covered) * k;
    const glassH = Math.min(s * k, HEIGHT * 1.02);
    c.solid.visible = solidH > 0.004;
    c.solid.scale.y = Math.max(solidH, 0.001);
    c.cap.visible = capH > 0.004;
    c.cap.position.y = solidH;
    c.cap.scale.y = Math.max(capH, 0.001);
    c.lid.visible = c.rim.visible = c.posts.visible = glassH > 0.02;
    c.lid.position.y = c.rim.position.y = glassH;
    c.posts.scale.y = Math.max(glassH, 0.001);
    c.hit.scale.y = Math.max(glassH, solidH + capH, 0.12);
  }

  function tick(now: number) {
    frame = 0;
    const dt = Math.min(0.1, (now - (last || now - 16)) / 1000);
    last = now;
    let moving = false;
    const k = 1 - Math.exp(-dt * 9);
    for (const c of columns) {
      if (c.wait > 0) {
        c.wait -= dt;
        moving = true;
        continue;
      }
      let rest = true;
      for (const key of ['d', 'c', 's'] as const) {
        const gap = c.to[key] - c.now[key];
        if (Math.abs(gap) * (HEIGHT / (data!.max || 1)) > 0.003) {
          c.now[key] += gap * k;
          rest = false;
        } else c.now[key] = c.to[key];
      }
      apply(c);
      if (!rest) moving = true;
    }
    renderer.render(scene, camera);
    if (moving) invalidate();
    else last = 0;
  }

  function invalidate() {
    if (compiled) frame ||= requestAnimationFrame(tick);
  }

  function build(next: SceneData) {
    for (const c of columns) scene.remove(c.group);
    columns = [];
    hovered = null;
    data = next;
    size = { w: next.cols.length * PITCH + 0.2, d: next.rows.length * PITCH + 0.2 };
    plinth.scale.set(size.w + 0.3, 1, size.d + 0.3);

    labels.replaceChildren(
      ...next.rows.map((r) => {
        const el = document.createElement('span');
        el.className = 'model-label model-label-row';
        const dot = document.createElement('i');
        dot.style.background = r.hex;
        const text = document.createElement('span');
        text.textContent = r.label;
        const inner = document.createElement('b');
        inner.append(text, dot);
        el.append(inner);
        return el;
      }),
      ...next.cols.map((label) => {
        const el = document.createElement('span');
        el.className = 'model-label model-label-col';
        const inner = document.createElement('b');
        inner.textContent = label;
        el.append(inner);
        return el;
      }),
    );

    columns = next.cells.map((cell) => {
      const group = new THREE.Group();
      group.position.set(colX(cell.col), 0, rowZ(cell.row));
      const solid = new THREE.Mesh(solidGeo, solidMat);
      const cap = new THREE.Mesh(capGeo, capMat);
      solid.castShadow = cap.castShadow = true;
      solid.receiveShadow = true;
      const lid = new THREE.Mesh(lidGeo, faces.plain);
      lid.renderOrder = 2;
      const rim = new THREE.LineSegments(rimGeo, rims.plain);
      const stems = new THREE.LineSegments(postGeo, posts.plain);
      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.userData.key = cell.key;
      group.add(solid, cap, lid, rim, stems, hit);
      scene.add(group);
      return {
        cell,
        group,
        solid,
        cap,
        lid,
        rim,
        posts: stems,
        hit,
        now: { d: 0, c: 0, s: 0 },
        to: { d: 0, c: 0, s: 0 },
        // The opening wave: back-left first.
        wait: reduced() ? 0 : (cell.row + cell.col) * 0.055,
      };
    });
  }

  function paint(c: Column) {
    const tone = c.cell.heavy ? 'heavy' : 'plain';
    c.lid.material = faces[tone];
    c.rim.material = c === hovered ? rims.hot : rims[tone];
    c.posts.material = c === hovered ? posts.hot : posts[tone];
  }

  function setData(next: SceneData) {
    const rebuilt = data?.shape !== next.shape;
    if (rebuilt) build(next);
    else data = next;
    const byKey = new Map(next.cells.map((c) => [c.key, c]));
    for (const c of columns) {
      c.cell = byKey.get(c.cell.key)!;
      c.to = { d: c.cell.demand, c: c.cell.covered, s: c.cell.stock };
      if (reduced()) {
        c.now = { ...c.to };
        c.wait = 0;
      }
      apply(c);
      paint(c);
    }
    place();
    if (!compiled && rebuilt) {
      const ready = () => {
        if (dead) return;
        compiled = true;
        invalidate();
      };
      renderer.compileAsync(scene, camera).then(ready, ready);
    } else invalidate();
  }

  // ---------- pointer and keyboard ----------
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let drag: { x: number; y: number; moved: boolean } | null = null;

  function under(e: PointerEvent): Column | null {
    const box = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    scene.updateMatrixWorld();
    const hit = ray.intersectObjects(columns.map((c) => c.hit), false)[0];
    return hit ? (columns.find((c) => c.hit === hit.object) ?? null) : null;
  }

  function setHover(next: Column | null, e?: PointerEvent) {
    const previous = hovered;
    hovered = next;
    if (previous) paint(previous);
    if (next) paint(next);
    renderer.domElement.style.cursor = next ? 'pointer' : 'grab';
    const box = host.getBoundingClientRect();
    events.hover(next?.cell.key ?? null, e ? e.clientX - box.left : 0, e ? e.clientY - box.top : 0);
    if (previous !== next) invalidate();
  }

  function turn(dx: number, dy: number) {
    azimuth = THREE.MathUtils.clamp(azimuth - dx, -1.3, -0.08);
    elevation = THREE.MathUtils.clamp(elevation + dy, 0.28, 1.35);
    place();
    invalidate();
  }

  const down = (e: PointerEvent) => {
    drag = { x: e.clientX, y: e.clientY, moved: false };
    renderer.domElement.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag = { x: e.clientX, y: e.clientY, moved: true };
      setHover(null);
      renderer.domElement.style.cursor = 'grabbing';
      turn(dx * 0.006, dy * 0.005);
      return;
    }
    setHover(under(e), e);
  };
  const up = (e: PointerEvent) => {
    const wasClick = drag && !drag.moved;
    drag = null;
    if (!wasClick) return;
    const c = under(e);
    if (c) events.pick(c.cell.key);
  };
  const leave = () => {
    if (!drag) setHover(null);
  };
  const cancel = () => (drag = null);
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('pointercancel', cancel);

  const resize = new ResizeObserver(() => {
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    place();
    // Draw straight away: resizing clears the canvas.
    if (compiled) renderer.render(scene, camera);
  });
  resize.observe(host);

  return {
    setData,
    turn,
    dispose() {
      dead = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('pointercancel', cancel);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          for (const m of [o.material].flat()) m.dispose();
        }
      });
      for (const g of [solidGeo, capGeo, hitGeo, lidGeo, rimGeo, postGeo]) g.dispose();
      for (const m of [solidMat, capMat, hitMat, ...[faces, rims, posts].flatMap((x) => Object.values(x))]) m.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      labels.remove();
    },
  };
}

export type DemandScene = ReturnType<typeof createDemandScene>;
