// The 3D world: a paper model of a Kubernetes platform on a blue sheet.
// A hub (the control plane) with eight areas around it, one per skill area.
// Each area starts as a ghost drawing and is "printed" solid as t reaches it.

import {
  THREE, TAU, clamp, lerp, smooth, PAL, Batch, Route,
  makeBuildMaterial, makeBuildDepthMaterial, makeLineMaterial, buildProgress, loadIcon, iconPlane, logoPlane,
} from './kit.js';
import { LineSegments2, LineSegmentsGeometry } from './vendor/three.bundle.min.js';
import { AREAS, N, areaBuild, T_SYNCED, T_CONTACT } from './timeline.js';

// Every area is laid out in its own coordinates: x across the plate, z away
// from the hub. The area's group is turned to its angle and moved out by SHIFT.
const P = 0.22;                       // top of an area plate
const R_IN = 5.5;                     // plates start here…
const R_OUT = 13.2;                   // …and end here (z in the area's coordinates)
const SHIFT = 1.6;                    // how far each area stands out from the centre
const HALF = Math.tan(Math.PI / N);   // half-width of a polygon side per unit of apothem
const hw = (z) => HALF * (z + SHIFT) - 0.3;  // usable half-width of a plate at z
const angleOf = (i) => (i - 1) * TAU / N;
const HUB_R = 4.2;                    // the hub's base, corner to centre
const HZ = 3.0;                       // z of "at the hub", for flows that end or start there
const MARKS = R_OUT + 2.0;            // z of the row of tool logos in front of a plate

const WORKLOADS = [
  'payments-api', 'payments-api', 'payments-api', 'payments-api',
  'ledger', 'ledger', 'ledger', 'accounts', 'accounts', 'accounts',
  'fx-rates', 'fx-rates', 'statements', 'statements', 'statements',
  'notifications', 'notifications', 'kafka-0', 'kafka-1', 'kafka-2',
];
const hash = () => Math.random().toString(36).slice(2, 7).padEnd(5, 'x');
const podName = (w) => (/-\d$/.test(w) ? w : `${w}-${hash()}`);

export function createWorld({ canvas, calloutLayer, onPod = () => {}, lowPower = false }) {
  /* ───────── Renderer, scene, light ───────── */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(new THREE.Color(PAL.sheet), 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let pixelRatio = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2);
  renderer.setPixelRatio(pixelRatio);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(PAL.sheet), 38, 98);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 240);
  const root = new THREE.Group();
  scene.add(root);

  const hemi = new THREE.HemisphereLight(new THREE.Color().setRGB(0.78, 0.87, 1.0), new THREE.Color().setRGB(0.2, 0.42, 1.0), 0.72 * Math.PI);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 0.6 * Math.PI);
  sun.position.set(-15, 28, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 4, far: 74 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2.5;
  scene.add(sun);

  const paperMat = new THREE.MeshLambertMaterial({ color: PAL.paper, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
  const blueMat = new THREE.MeshLambertMaterial({ color: PAL.sheet });
  const plateMat = new THREE.MeshLambertMaterial({ color: PAL.plate, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
  const plateLine = makeLineMaterial({ width: 1.1, opacity: 0.55 });
  const hubLine = makeLineMaterial({ width: 1.2, opacity: 0.5 });
  const actorLine = makeLineMaterial({ width: 1.2, opacity: 0.85 });

  /* ───────── Sheet: shadow catcher and a polar grid ───────── */
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShadowMaterial({ color: new THREE.Color(PAL.ink), opacity: 0.22 }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = 0.004;
  catcher.receiveShadow = true;
  root.add(catcher);

  {
    const g = [];
    const ring = (a) => {
      const r = a / Math.cos(Math.PI / N);
      for (let k = 0; k < N; k++) {
        const a0 = angleOf(k + 1) - Math.PI / N;
        const a1 = a0 + TAU / N;
        g.push(Math.sin(a0) * r, 0.01, Math.cos(a0) * r, Math.sin(a1) * r, 0.01, Math.cos(a1) * r);
      }
    };
    const edge = MARKS + SHIFT;       // the first ring runs through the tool logos
    for (const a of [edge, edge + 2.8, edge + 6.4, edge + 11, edge + 17, edge + 25, edge + 35, edge + 47]) ring(a);
    for (let k = 0; k < 4 * N; k++) {
      const a = (k / (4 * N)) * TAU - Math.PI / N;
      const inner = k % 4 === 0 ? edge - 1.3 : edge;
      const r0 = inner / Math.cos(((a + Math.PI / N) % (TAU / N)) - Math.PI / N);
      g.push(Math.sin(a) * r0, 0.01, Math.cos(a) * r0, Math.sin(a) * 86, 0.01, Math.cos(a) * 86);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g, 3));
    const grid = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, fog: true, depthWrite: false }));
    root.add(grid);
  }

  /* ───────── Callouts (HTML labels pinned to 3D points) ───────── */
  const callouts = [];
  const addCallout = (text, world, key, need = null, minor = false) => {
    const el = document.createElement('span');
    el.className = minor ? 'callout callout-minor' : 'callout';   // minor: hidden where the model is small
    el.innerHTML = `<b></b>`;
    el.firstChild.textContent = text;
    calloutLayer.appendChild(el);
    callouts.push({ el, world, key, need, shown: 0 });
  };

  /* ───────── Flows: small dots that travel along routes ───────── */
  const flowDefs = [];
  let flowCount = 0;
  const addFlow = (points, o) => {
    const def = { route: new Route(points), n: o.n || 3, speed: o.speed || 2, size: o.size || 0.11, amber: !!o.amber, on: o.on, phase: o.phase || 0, first: flowCount };
    flowCount += def.n;
    flowDefs.push(def);
    return def;
  };

  /* ───────── Hub: the control plane ───────── */
  {
    const b = new Batch();
    // Eight-sided, one face towards each area.
    const tier = (r, h, y) => b.prism(r, h, 0, y, 0, { sides: N, ry: Math.PI / N });
    tier(HUB_R, 0.3, 0);
    tier(3.2, 1.0, 0.3);
    tier(2.4, 0.9, 1.3);
    tier(1.6, 0.8, 2.2);
    tier(0.55, 0.75, 3.0);
    const r0 = HUB_R * Math.cos(Math.PI / N) - 0.05;
    const r1 = R_IN + SHIFT;
    for (let i = 1; i <= N; i++) {
      const a = angleOf(i);
      const r = (r0 + r1) / 2;
      b.box(0.62, 0.12, r1 - r0, Math.sin(a) * r, 0, Math.cos(a) * r, { ry: a });
    }
    const { mesh, lines } = b.build(paperMat, hubLine);
    root.add(mesh, lines);
  }
  const helm = new THREE.Group();
  {
    const b = new Batch();
    b.ring(2.15, 0.11, 0, 0, 0, { rx: Math.PI / 2, edges: false });
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU;
      b.box(0.12, 0.09, 1.85, Math.sin(a) * 1.12, -0.045, Math.cos(a) * 1.12, { ry: a, edges: false });
    }
    const { mesh } = b.build(paperMat, null);
    helm.add(mesh);
    helm.scale.setScalar(1.25);       // the Kubernetes wheel keeps its seven spokes
    helm.position.y = 3.55;
    root.add(helm);
  }
  addCallout('Control plane', new THREE.Vector3(0, 3.9, 0), 0);

  /* ───────── Areas ───────── */
  const areas = [null];
  const makeArea = (i, stagger = 2.2) => {
    const group = new THREE.Group();
    group.rotation.y = angleOf(i);
    group.position.set(Math.sin(angleOf(i)) * SHIFT, 0, Math.cos(angleOf(i)) * SHIFT);
    root.add(group);
    group.updateMatrixWorld(true);
    const a = { i, group, batch: new Batch(), accent: new Batch(), stagger, mats: [], decals: [], marks: [], top: 0, b: 0 };
    // The plate the area stands on.
    const pb = new Batch();
    pb.slab([[-hw(R_IN), R_IN], [hw(R_IN), R_IN], [hw(R_OUT), R_OUT], [-hw(R_OUT), R_OUT]], P, 0);
    const plate = pb.build(plateMat, plateLine);
    group.add(plate.mesh, plate.lines);
    a.world = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(group.matrixWorld);
    // An icon printed on a surface. Kubernetes icons fill a heptagon of radius r; tool logos sit inside it.
    a.decal = (name, x, y, z, r, delay = 0) => {
      const { w, h, dy } = name.startsWith('tools/') ? logoPlane(r) : iconPlane(r);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y + 0.014, z - dy);
      m.renderOrder = 3;
      m.visible = false;
      loadIcon(name).then((tex) => { if (tex) { m.material.map = tex; m.material.needsUpdate = true; m.userData.ready = true; } });
      group.add(m);
      a.decals.push({ m, y, delay });
    };
    // A tile with an icon on it: the heptagon of the Kubernetes icons, as an object. A tool logo shows in its own colours.
    a.tile = (name, x, z, r = 0.55, h = 0.3, delay = 0) => {
      a.batch.prism(r, h, x, P, z, { delay });
      a.decal(name, x, P + h, z, r, delay);
    };
    // The logos of the area's tools, as white tokens in a row on the sheet in front of the plate.
    const logos = AREAS[i - 1].logos;
    const mr = logos.length > 3 ? 0.94 : logos.length > 2 ? 1.02 : 1.14;
    logos.forEach((name, k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(mr * 2, mr * 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set((k - (logos.length - 1) / 2) * mr * 2.24, 0.03, MARKS);
      m.renderOrder = 1;
      m.visible = false;
      loadIcon(`tools/${name}`, 384, { plate: true }).then((tex) => { if (tex) { m.material.map = tex; m.material.needsUpdate = true; m.visible = true; } });
      group.add(m);
      a.marks.push(m);
    });
    a.callout = (text, x, y, z, minor = false) => addCallout(text, a.world(x, y, z), i, a, minor);
    a.actor = (fn, delay = 0) => {
      const sub = new Batch();
      fn(sub);
      for (let k = 0; k < sub.delay.length; k++) sub.delay[k] = delay;
      const mat = makeBuildMaterial({ stagger: a.stagger });
      const { mesh, lines } = sub.build(mat, actorLine);
      const g = new THREE.Group();
      g.add(mesh);
      if (lines) g.add(lines);
      group.add(g);
      a.mats.push(mat);
      if (sub.top > a.top) a.top = sub.top;
      return g;
    };
    a.flow = (pts, o) => addFlow(pts.map(([x, y, z]) => a.world(x, y, z)), { ...o, on: o.on || (() => (a.b >= 1 ? 1 : 0)) });
    a.finish = () => {
      const mat = makeBuildMaterial({ stagger: a.stagger });
      a.line = makeLineMaterial();
      const built = a.batch.build(mat, a.line);
      group.add(built.mesh);
      if (built.lines) group.add(built.lines);
      a.mats.push(mat);
      a.top = Math.max(a.top, built.top);
      if (a.accent.pos.length) {
        const amat = makeBuildMaterial({ stagger: a.stagger, color: PAL.sheet });
        const acc = a.accent.build(amat, null);
        group.add(acc.mesh);
        a.mats.push(amat);
        a.top = Math.max(a.top, acc.top);
      }
    };
    areas[i] = a;
    return a;
  };

  // A flat connection on a plate, from one point to another.
  const link = (b, x1, z1, x2, z2, delay, w = 0.12) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    b.box(w, 0.06, Math.hypot(dx, dz), (x1 + x2) / 2, P, (z1 + z2) / 2, { ry: Math.atan2(dx, dz), delay, edges: false });
  };

  // Shared bits for small moving parts.
  const lampGeo = new THREE.BoxGeometry(1, 1, 1);
  const lamp = (color = PAL.signal) => new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0 }));

  /* 01 Cloud and infrastructure as code: two cloud regions, built from modules */
  {
    const a = makeArea(1);
    const b = a.batch;
    for (const s of [-1, 1]) {
      const x = s * 2.05;
      const z = 10.05;
      const d = s < 0 ? 0 : 0.18;
      b.box(3.4, 0.34, 3.4, x, P, z, { delay: d });
      b.box(2.7, 0.34, 2.7, x, P + 0.34, z, { delay: d + 0.1 });
      b.box(2.0, 0.3, 2.0, x, P + 0.68, z, { delay: d + 0.2 });
      b.prism(0.8, 0.42, x, P + 0.98, z, { delay: d + 0.32 });
      a.decal(s < 0 ? 'tools/aws' : 'tools/azure', x, P + 1.4, z, 0.8, d + 0.32);
      for (const [dx, dz] of [[-1.05, 1.05], [1.05, 1.05], [-1.05, -1.05], [1.05, -1.05]]) {
        b.box(0.36, 0.3, 0.36, x + dx, P + 0.68, z + dz, { delay: d + 0.26 });
      }
    }
    b.box(0.72, 0.18, 1.3, 0, P, 10.05, { delay: 0.3 });
    // The code itself: a tablet of declarations, facing outward.
    b.box(1.7, 0.3, 0.8, 0, P, 6.95, { delay: 0.45 });
    b.box(2.5, 1.75, 0.14, 0, P + 0.3, 6.95, { delay: 0.5 });
    [1.9, 1.3, 1.7, 0.9].forEach((w, k) => a.accent.box(w, 0.14, 0.05, -0.95 + w / 2, P + 1.62 - k * 0.36, 7.04, { delay: 0.6, edges: false }));
    // Modules, ready to be composed.
    [-3.3, -1.65, 0, 1.65, 3.3].forEach((x, k) => b.box(0.74, 0.74, 0.74, x, P, 12.5, { delay: 0.55 + k * 0.05, ry: (k % 2) * 0.2 }));
    b.box(0.74, 0.74, 0.74, -2.45, P + 0.74, 12.5, { delay: 0.85, ry: 0.35 });
    a.accent.box(0.74, 0.74, 0.74, 1.65, P + 0.74, 12.5, { delay: 0.9, ry: -0.15 });
    b.segment(1.65 - 0.4, P + 1.48, 12.5 + 0.34, 1.65 + 0.34, P + 1.48, 12.5 + 0.4);
    // The two tools the code is written with.
    a.tile('tools/terraform', -0.78, 7.82, 0.5, 0.26, 0.56);
    a.tile('tools/ansible', 0.78, 7.82, 0.5, 0.26, 0.6);
    a.finish();
    a.callout('AWS · EKS', -2.05, P + 1.45, 10.05);
    a.callout('Azure · AKS', 2.05, P + 1.45, 10.05);
    a.callout('Terraform · Ansible', 0, P + 2.1, 6.95);
    a.flow([[-2.05, P + 0.2, 8.3], [-2.05, P + 0.2, 6.2], [0, 0.3, HZ]], { n: 2, speed: 1.6, size: 0.075 });
    a.flow([[2.05, P + 0.2, 8.3], [2.05, P + 0.2, 6.2], [0, 0.3, HZ]], { n: 2, speed: 1.6, phase: 0.4, size: 0.075 });
  }

  /* 02 Kubernetes platform: the node pool, with a rolling upgrade */
  const nodes = [];
  const pods = [];
  let podTex = null;
  {
    const a = makeArea(2);
    const b = a.batch;
    const spots = [[-1.85, 7.9], [1.85, 7.9], [-3.3, 11.2], [0, 11.2], [3.3, 11.2]];
    spots.forEach(([x, z], k) => {
      b.prism(1.6, 0.14, x, P, z, { delay: k * 0.12 });
    });
    // Backbone between the nodes and to the hub.
    b.box(0.3, 0.07, 2.0, 0, P, 6.6, { delay: 0.05, edges: false });
    b.box(3.7, 0.07, 0.3, 0, P, 7.9, { delay: 0.1, edges: false });
    b.box(6.6, 0.07, 0.3, 0, P, 11.2, { delay: 0.3, edges: false });
    b.box(0.3, 0.07, 3.3, 0, P, 9.55, { delay: 0.2, edges: false });
    a.finish();
    a.top = Math.max(a.top, 1.35);

    const nodeBatch = new Batch();
    nodeBatch.prism(1.42, 0.42, 0, 0, 0);
    const nodeGeoSrc = nodeBatch.build(paperMat, null).mesh.geometry;
    const nodeEdges = new LineSegmentsGeometry().setPositions(new THREE.EdgesGeometry(nodeGeoSrc, 28).attributes.position.array);
    const podBatch = new Batch();
    podBatch.prism(0.36, 0.46, 0, 0, 0);
    const podGeo = podBatch.build(paperMat, null).mesh.geometry;
    const podEdges = new LineSegmentsGeometry().setPositions(new THREE.EdgesGeometry(podGeo, 28).attributes.position.array);
    const podPlane = iconPlane(0.36);
    const podDecalGeo = new THREE.PlaneGeometry(podPlane.w, podPlane.h);

    let w = 0;
    spots.forEach(([x, z], k) => {
      const mat = makeBuildMaterial({ stagger: 0 });
      const mesh = new THREE.Mesh(nodeGeoSrc, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.customDepthMaterial = makeBuildDepthMaterial(mat.userData.u);
      const g = new THREE.Group();
      g.position.set(x, P + 0.14, z);
      g.add(mesh, new LineSegments2(nodeEdges, actorLine));
      a.group.add(g);
      const node = { g, mat, delay: k * 0.12 + 0.08, fill: 0, lift: 0 };
      nodes.push(node);
      for (let s = 0; s < 4; s++) {
        const ang = Math.PI / 4 + s * (Math.PI / 2);
        const pmat = makeBuildMaterial({ stagger: 0 });
        const pm = new THREE.Mesh(podGeo, pmat);
        pm.castShadow = true;
        pm.customDepthMaterial = makeBuildDepthMaterial(pmat.userData.u);
        const dm = new THREE.Mesh(podDecalGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
        dm.rotation.x = -Math.PI / 2;
        dm.position.set(0, 0.474, -podPlane.dy);
        dm.renderOrder = 3;
        dm.visible = false;
        const pg = new THREE.Group();
        pg.position.set(Math.sin(ang) * 0.78, 0.42, Math.cos(ang) * 0.78);
        pg.add(pm, new LineSegments2(podEdges, actorLine), dm);
        g.add(pg);
        const workload = WORKLOADS[w++ % WORKLOADS.length];
        const pod = { g: pg, mesh: pm, mat: pmat, decal: dm, node, workload, name: podName(workload), delay: node.delay + 0.1 + s * 0.04, state: 'run', timer: 0, fill: 0, own: 1, hover: 0 };
        pm.userData.pod = pod;
        pods.push(pod);
      }
    });
    loadIcon('pod').then((tex) => {
      podTex = tex;
      if (tex) for (const p of pods) { p.decal.material.map = tex; p.decal.material.needsUpdate = true; }
    });
    a.callout('Worker node', -3.3, P + 0.6, 12.6);
    a.callout('Pods', 1.85, P + 1.1, 7.9);
    a.callout('Rolling upgrade', 3.3, P + 0.6, 11.2);
    a.flow([[0, P + 0.2, 11.2], [0, P + 0.2, 7.9], [0, P + 0.2, 5.6], [0, 0.3, HZ]], { n: 3, speed: 1.8, size: 0.075 });
  }

  /* 03 CI/CD: a pipeline of four gates, ending in a registry */
  const gates = [];
  const tokens = [];
  const PIPE_Z = 10.7;
  {
    const a = makeArea(3);
    const b = a.batch;
    b.box(9.3, 0.16, 1.1, 0, P, PIPE_Z, { delay: 0 });
    ['Build', 'Test', 'Scan', 'Release'].forEach((name, k) => {
      const x = -3.3 + k * 2.2;
      const d = 0.1 + k * 0.14;
      b.box(0.26, 1.75, 0.26, x, P, PIPE_Z - 0.95, { delay: d });
      b.box(0.26, 1.75, 0.26, x, P, PIPE_Z + 0.95, { delay: d });
      b.box(0.36, 0.3, 2.3, x, P + 1.75, PIPE_Z, { delay: d + 0.05 });
      const l = lamp();
      l.scale.set(0.2, 0.1, 1.5);
      l.position.set(x, P + 1.69, PIPE_Z);
      a.group.add(l);
      gates.push({ x, lamp: l, glow: 0 });
      a.callout(name, x, P + 2.08, PIPE_Z + 1.1);
    });
    // Runners behind the track.
    for (const x of [-2.2, 2.2]) {
      b.box(1.5, 1.0, 1.3, x, P, 12.45, { delay: 0.25 });
      b.box(1.14, 0.1, 0.96, x, P + 1.0, 12.45, { delay: 0.32 });
    }
    // Release line to the cluster, and the registry: image layers, stacked.
    b.box(0.3, 0.07, 4.4, 3.3, P, 8.0, { delay: 0.5, edges: false });
    b.box(3.1, 0.07, 0.3, 1.9, P, 5.95, { delay: 0.55, edges: false });
    for (let k = 0; k < 5; k++) b.prism(0.9, 0.24, 0.75, P + k * 0.31, 8.1, { sides: 28, delay: 0.55 + k * 0.06 });
    b.box(0.6, 0.6, 0.6, -1.5, P, 8.3, { delay: 0.6, ry: 0.3 });
    b.box(0.6, 0.6, 0.6, -2.1, P, 7.6, { delay: 0.65, ry: -0.2 });
    b.box(0.6, 0.6, 0.6, -1.65, P + 0.6, 7.95, { delay: 0.7, ry: 0.1 });
    // Logos sit on white paper, so their own colours read.
    a.decal('tools/harbor', 0.75, P + 4 * 0.31 + 0.24, 8.1, 0.86, 0.86);
    a.decal('tools/renovate', -2.2, P + 1.1, 12.45, 0.6, 0.34);
    a.decal('tools/gitlab', 2.2, P + 1.1, 12.45, 0.6, 0.34);
    a.finish();
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(lampGeo, paperMat);
      m.castShadow = true;
      m.visible = false;
      a.group.add(m);
      tokens.push({ m, off: k / 3 });
    }
    a.callout('GitLab CI', -4.4, P + 0.3, PIPE_Z);
    a.callout('Harbor · Artifactory', 0.75, P + 1.55, 8.1);
    a.callout('Renovate', -2.2, P + 1.15, 12.45);
  }

  /* 04 GitOps: Git feeds the Argo CD ring, which syncs a tree of resources */
  let argoRing = null;
  {
    const a = makeArea(4);
    const b = a.batch;
    const RX = -2.75;
    const RZ = 10.9;
    b.box(1.7, 0.5, 1.1, RX, P, RZ, { delay: 0.15 });
    // Git history arriving from outside.
    b.box(0.16, 0.1, 1.75, RX, P, 12.3, { delay: 0, edges: false });
    b.box(0.16, 0.1, 1.2, RX + 0.62, P, 12.45, { delay: 0.02, edges: false, ry: 0.5 });
    [[RX, 13.0], [RX, 12.45], [RX, 11.9], [RX + 0.95, 12.9]].forEach(([x, z], k) => b.prism(0.2, 0.16, x, P, z, { sides: 14, delay: k * 0.03 }));
    // Resource tree.
    const T = 0.3;
    const tiles = [
      ['crd', 0.95, 11.6, 0.66, 0.3],
      ['deploy', -0.35, 9.75, 0.6, 0.42], ['svc', 2.35, 9.75, 0.6, 0.46],
      ['rs', -0.35, 8.05, 0.56, 0.56], ['ep', 2.35, 8.05, 0.56, 0.6],
      ['pod', -1.45, 6.45, 0.5, 0.72], ['pod', -0.35, 6.25, 0.5, 0.78], ['pod', 0.75, 6.45, 0.5, 0.84],
    ];
    for (const [name, x, z, r, d] of tiles) {
      b.prism(r, T, x, P, z, { delay: d });
      a.decal(name, x, P + T, z, r, d);
    }
    link(b, RX + 0.85, RZ, 0.4, 11.4, 0.25);
    link(b, 0.95, 11.0, -0.35, 10.35, 0.36); link(b, 0.95, 11.0, 2.35, 10.35, 0.4);
    link(b, -0.35, 9.2, -0.35, 8.6, 0.5); link(b, 2.35, 9.2, 2.35, 8.6, 0.54);
    link(b, -0.35, 7.5, -1.45, 6.95, 0.66); link(b, -0.35, 7.5, -0.35, 6.75, 0.72); link(b, -0.35, 7.5, 0.75, 6.95, 0.78);
    // Argo CD on its base, and the Git server the commits come from.
    a.decal('tools/argo', RX, P + 0.5, RZ, 0.5, 0.2);
    a.tile('tools/gitlab', RX - 1.4, 12.6, 0.52, 0.28, 0.04);
    a.finish();
    argoRing = a.actor((s) => s.ring(1.75, 0.2, 0, 0, 0, { edgeAngle: 20 }), 0.2);
    argoRing.position.set(RX, P + 0.5 + 1.95, RZ);
    a.top = Math.max(a.top, P + 4.4);
    a.callout('Argo CD', RX, P + 4.45, RZ);
    a.callout('Git · desired state', RX + 0.95, P + 0.3, 12.9);
    a.callout('Live state', 0.75, P + 0.45, 6.45);
    a.flow([[RX, P + 0.32, 13.15], [RX, P + 0.32, 11.5], [RX, P + 2.4, RZ]], { n: 3, speed: 1.2, amber: true, size: 0.1 });
    a.flow([[RX, P + 2.4, RZ], [0.95, P + 0.5, 11.6], [-0.35, P + 0.5, 9.75], [-0.35, P + 0.5, 8.05], [-0.35, P + 0.5, 6.25], [0, 0.4, HZ]], { n: 4, speed: 2.6, amber: true, size: 0.085 });
    a.flow([[0.95, P + 0.5, 11.6], [2.35, P + 0.5, 9.75], [2.35, P + 0.5, 8.05]], { n: 2, speed: 2.2, amber: true, size: 0.085, phase: 0.3 });
  }

  /* 05 Networking: an ingress gate and a mesh between services */
  {
    const a = makeArea(5);
    const b = a.batch;
    b.box(0.55, 2.2, 0.55, -2.5, P, 12.4, { delay: 0 });
    b.box(0.55, 2.2, 0.55, 2.5, P, 12.4, { delay: 0.05 });
    b.box(5.9, 0.4, 0.65, 0, P + 2.2, 12.4, { delay: 0.1 });
    a.accent.box(4.4, 0.1, 0.67, 0, P + 2.35, 12.4, { delay: 0.14, edges: false });
    b.box(1.7, 0.5, 0.75, 0, P, 11.05, { delay: 0.2 });
    for (const x of [-0.6, 0, 0.6]) b.box(0.16, 0.06, 1.0, x, P, 11.9, { delay: 0.15, edges: false });
    const svc = [[-2.9, 10.0], [-1.55, 7.75], [0.75, 8.9], [2.95, 10.1], [1.5, 6.75]];
    svc.forEach(([x, z], k) => {
      b.prism(0.56, 0.44, x, P, z, { delay: 0.3 + k * 0.08 });
      a.decal('svc', x, P + 0.44, z, 0.56, 0.3 + k * 0.08);
    });
    const top = (k) => new THREE.Vector3(svc[k][0], P + 0.5, svc[k][1]);
    const lb = new THREE.Vector3(0, P + 0.55, 11.05);
    const arcs = [[lb, top(0), 1.5], [lb, top(2), 1.7], [lb, top(3), 1.5], [top(0), top(1), 1.3], [top(1), top(2), 1.2], [top(2), top(4), 1.1], [top(3), top(2), 1.2], [top(1), top(4), 1.4]];
    const curves = arcs.map(([p, q, lift], k) => b.arc(p, q, lift, 0.045, { delay: 0.5 + k * 0.05 }));
    // The two tools that carry the traffic, either side of the gate.
    a.tile('tools/cilium', -4.0, 11.9, 0.58, 0.3, 0.22);
    a.tile('tools/istio', 4.0, 11.9, 0.58, 0.3, 0.26);
    a.finish();
    curves.forEach((c, k) => {
      const pts = c.getPoints(18).map((p) => [p.x, p.y, p.z]);
      a.flow(pts, { n: 2, speed: 2.3, size: 0.07, phase: k * 0.17 });
    });
    for (const x of [-0.6, 0, 0.6]) a.flow([[x * 2.4, P + 0.25, 14.6], [x, P + 0.25, 12.4], [x, P + 0.25, 11.4]], { n: 3, speed: 2.4, size: 0.075, phase: x });
    a.flow([[svc[4][0], P + 0.25, svc[4][1]], [0.6, P + 0.2, 5.6], [0, 0.3, HZ]], { n: 2, speed: 1.8, size: 0.075 });
    a.callout('Ingress', 0, P + 2.65, 12.4);
    a.callout('Cilium · Istio', -0.4, P + 1.75, 8.3);
  }

  /* 06 Security: a vault for secrets, a gate for sign-in, a seal for certificates */
  let vaultWheel = null;
  {
    const a = makeArea(6);
    const b = a.batch;
    const VX = -2.3;
    const VZ = 9.8;
    b.box(2.9, 0.25, 2.6, VX, P, VZ, { delay: 0 });
    b.box(2.6, 2.1, 2.3, VX, P + 0.25, VZ, { delay: 0.06 });
    b.prism(0.82, 0.18, VX, P + 1.3 - 0.09, VZ + 1.15 + 0.09, { sides: 28, rx: Math.PI / 2, delay: 0.3 });
    a.decal('tools/eso', VX, P + 2.35, VZ, 0.92, 0.3);
    // Perimeter wall, with one way in.
    const GX = 2.2;
    const GZ = 12.75;
    [-4.4, -2.2, 0, 4.4].forEach((x, k) => {
      b.box(1.8, 0.55, 0.36, x, P, GZ, { delay: 0.4 + k * 0.04 });
      b.box(0.5, 0.22, 0.36, x - 0.5, P + 0.55, GZ, { delay: 0.5 + k * 0.04 });
      b.box(0.5, 0.22, 0.36, x + 0.5, P + 0.55, GZ, { delay: 0.5 + k * 0.04 });
    });
    // Sign-in: the gate that every visitor passes.
    b.box(0.42, 1.95, 0.42, GX - 1.05, P, GZ, { delay: 0.52 });
    b.box(0.42, 1.95, 0.42, GX + 1.05, P, GZ, { delay: 0.56 });
    b.box(2.7, 0.36, 0.56, GX, P + 1.95, GZ, { delay: 0.62 });
    a.accent.box(1.68, 0.14, 0.5, GX, P + 1.81, GZ, { delay: 0.66, edges: false });
    a.tile('tools/dex', GX, 11.05, 0.6, 0.3, 0.6);
    // Certificates, issued and renewed without anyone asking.
    a.tile('tools/cert-manager', 2.45, 8.55, 0.64, 0.34, 0.5);
    a.tile('secret', -0.1, 6.75, 0.6, 0.34, 0.6);
    a.finish();
    vaultWheel = a.actor((s) => {
      s.ring(0.42, 0.07, 0, 0, 0, { sides: 7, edges: false });
      s.box(0.84, 0.08, 0.08, 0, -0.04, 0, { edges: false });
      s.box(0.08, 0.84, 0.08, 0, -0.42, 0, { edges: false });
    }, 0.36);
    vaultWheel.position.set(VX, P + 1.3, VZ + 1.15 + 0.26);
    a.callout('External Secrets', VX - 1.05, P + 2.35, VZ - 0.9);
    a.callout('Dex · SSO', GX - 1.05, P + 2.35, GZ);
    a.callout('cert-manager', 2.95, P + 0.4, 8.4);
    a.flow([[VX, P + 0.3, VZ - 1.3], [-0.8, P + 0.3, 7.3], [-0.1, P + 0.45, 6.75], [0, 0.3, HZ]], { n: 3, speed: 1.5, amber: true, size: 0.085 });
    a.flow([[GX, P + 0.25, 14.6], [GX, P + 0.25, GZ], [GX, P + 0.5, 11.05], [0.9, P + 0.3, 9.4]], { n: 3, speed: 1.9, size: 0.075 });
    a.flow([[2.45, P + 0.5, 8.55], [1.1, P + 0.3, 6.3], [0.2, 0.3, HZ]], { n: 2, speed: 1.4, size: 0.07, phase: 0.3 });
  }

  /* 07 Resilience: workloads, their backup store, the way back and an on-call post */
  let clockHand = null;
  let pager = null;
  {
    const a = makeArea(7);
    const b = a.batch;
    // What has to survive: a small set of workloads.
    const WX = -2.45;
    const WZ = 9.6;
    b.box(2.7, 0.2, 2.7, WX, P, WZ, { delay: 0 });
    [[-0.62, -0.62, 1.25], [0.62, -0.62, 0.85], [-0.62, 0.62, 0.7], [0.62, 0.62, 1.05]].forEach(([dx, dz, h], k) => {
      b.box(0.92, h, 0.92, WX + dx, P + 0.2, WZ + dz, { delay: 0.05 + k * 0.05 });
    });
    // The backup store: three volumes, stacked.
    const SX = 2.4;
    const SZ = 9.9;
    for (let k = 0; k < 3; k++) {
      b.prism(1.22, 0.5, SX, P + k * 0.66, SZ, { sides: 30, delay: 0.2 + k * 0.1 });
      if (k < 2) b.prism(0.86, 0.16, SX, P + 0.5 + k * 0.66, SZ, { sides: 30, delay: 0.25 + k * 0.1, edges: false });
    }
    a.decal('tools/velero', SX, P + 1.82, SZ, 0.9, 0.46);
    // Restore: the way back, over the top.
    const from = new THREE.Vector3(SX - 0.5, P + 1.86, SZ);
    const to = new THREE.Vector3(WX + 0.3, P + 1.5, WZ);
    const restore = b.arc(from, to, 2.5, 0.05, { delay: 0.6 });
    // The schedule: a clock at the back.
    const CZ = 12.35;
    b.box(1.0, 0.2, 0.56, 0, P, CZ, { delay: 0.5 });
    b.box(0.14, 0.42, 0.14, 0, P + 0.2, CZ, { delay: 0.52, edges: false });
    b.ring(0.86, 0.085, 0, P + 0.62 + 0.86, CZ, { sides: 32, delay: 0.56, edgeAngle: 60 });
    [0, 1, 2, 3].forEach((k) => {
      const an = k * Math.PI / 2;
      a.accent.box(0.09, 0.2, 0.06, Math.sin(an) * 0.64, P + 0.62 + 0.86 + Math.cos(an) * 0.64 - 0.1, CZ, { delay: 0.6, edges: false });
    });
    // On-call: a post with a lamp, at the front corner.
    const OX = 3.95;
    const OZ = 12.2;
    b.box(0.86, 0.95, 0.86, OX, P, OZ, { delay: 0.64 });
    a.accent.box(0.62, 0.1, 0.62, OX, P + 0.95, OZ, { delay: 0.68, edges: false });
    link(b, WX + 1.35, WZ, SX - 1.2, SZ, 0.3, 0.3);
    a.finish();
    clockHand = a.actor((s) => {
      s.box(0.075, 0.6, 0.07, 0, 0, 0, { edges: false });
      s.prism(0.1, 0.1, 0, -0.05, 0, { sides: 12, rx: Math.PI / 2, edges: false });
    }, 0.6);
    clockHand.position.set(0, P + 0.62 + 0.86, CZ);
    pager = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), new THREE.MeshBasicMaterial({ color: PAL.signal, transparent: true, opacity: 0 }));
    pager.position.set(OX, P + 1.24, OZ);
    a.group.add(pager);
    a.top = Math.max(a.top, P + 3.4);
    a.callout('Velero backup', SX + 0.75, P + 1.86, SZ - 0.75);
    a.callout('Restore', 0, P + 2.98, (SZ + WZ) / 2);
    a.callout('Schedule', 0, P + 2.42, CZ, true);
    a.callout('On-call', OX, P + 1.45, OZ);
    a.flow([[WX + 1.35, P + 0.3, WZ], [SX - 1.2, P + 0.3, SZ]], { n: 3, speed: 1.3, size: 0.075 });
    a.flow(restore.getPoints(18).map((p) => [p.x, p.y, p.z]), { n: 2, speed: 1.6, amber: true, size: 0.085 });
    a.flow([[0, 0.3, HZ], [-0.9, P + 0.3, 7.0], [WX, P + 0.3, WZ - 1.45]], { n: 2, speed: 1.5, size: 0.07, phase: 0.2 });
  }

  /* 08 Observability: a scraping tower, dashboards, a live chart and the service graph */
  const bars = [];
  const screens = [];
  let radar = null;
  let beacon = null;
  {
    const a = makeArea(8);
    const b = a.batch;
    const TX = -2.35;
    const TZ = 9.0;
    b.prism(1.1, 0.3, TX, P, TZ, { delay: 0 });
    b.prism(0.56, 3.5, TX, P + 0.3, TZ, { rTop: 0.4, delay: 0.05 });
    b.prism(0.95, 0.24, TX, P + 3.8, TZ, { delay: 0.5 });
    b.box(0.07, 0.95, 0.07, TX, P + 4.04, TZ, { delay: 0.6, edges: false });
    // Dashboards.
    const panels = [[2.15, 9.35, 2.7, 1.7, -0.32, 0.25], [3.5, 11.55, 1.9, 1.2, -0.55, 0.4]];
    for (const [x, z, w, h, ry, d] of panels) {
      b.box(0.12, 0.7, 0.12, x, P, z, { delay: d, edges: false });
      b.box(0.9, 0.1, 0.5, x, P, z, { delay: d, ry });
      b.box(w, h, 0.12, x, P + 0.7, z, { delay: d + 0.08, ry });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.24, h - 0.24), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }));
      m.position.set(x + Math.sin(ry) * 0.066, P + 0.7 + h / 2, z + Math.cos(ry) * 0.066);
      m.rotation.y = ry;
      m.renderOrder = 3;
      a.group.add(m);
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = Math.round(320 * (h - 0.24) / (w - 0.24));
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      m.material.map = tex;
      screens.push({ m, c, tex, ctx: c.getContext('2d'), seed: x, topY: P + 0.7 + h, delay: d + 0.08 });
    }
    // Bar chart plinth.
    b.box(4.2, 0.14, 0.86, -0.3, P, 12.3, { delay: 0.45 });
    b.box(0.08, 1.25, 0.08, -0.2, P, 6.5, { delay: 0.6, edges: false });
    b.prism(0.3, 0.1, -0.2, P, 6.5, { delay: 0.6, sides: 12 });
    a.decal('tools/prometheus', TX, P + 4.04, TZ, 0.95, 0.5);
    a.tile('tools/grafana', 1.2, 10.85, 0.52, 0.28, 0.36);
    // Kiali: the service graph, drawn on the plate.
    const KX = -1.0;
    const KZ = 7.75;
    a.tile('tools/kiali', KX, KZ, 0.52, 0.28, 0.62);
    [[KX - 0.9, KZ - 0.85], [KX + 0.7, KZ - 0.2], [KX + 0.1, KZ + 1.15]].forEach(([x, z], k, all) => {
      b.prism(0.2, 0.2, x, P, z, { sides: 14, delay: 0.68 + k * 0.04 });
      link(b, KX, KZ, x, z, 0.66 + k * 0.04, 0.09);
      const [nx, nz] = all[(k + 1) % all.length];
      link(b, x, z, nx, nz, 0.74, 0.09);
    });
    a.finish();
    for (let k = 0; k < 7; k++) {
      const m = new THREE.Mesh(lampGeo, blueMat);
      m.castShadow = true;
      m.visible = false;
      m.position.set(-0.3 - 1.65 + k * 0.55, P + 0.14, 12.3);
      m.scale.set(0.36, 0.001, 0.36);
      a.group.add(m);
      bars.push({ m, seed: k * 1.7 });
    }
    radar = a.actor((s) => s.ring(0.7, 0.06, 0, 0, 0, { rx: Math.PI / 2, sides: 7, edges: false }), 0.6);
    radar.position.set(TX, P + 4.6, TZ);
    beacon = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), new THREE.MeshBasicMaterial({ color: PAL.signal, transparent: true, opacity: 0 }));
    beacon.position.set(-0.2, P + 1.38, 6.5);
    a.group.add(beacon);
    a.top = Math.max(a.top, P + 5.0);
    a.callout('Prometheus', TX, P + 4.1, TZ);
    a.callout('Grafana', 2.15, P + 2.45, 9.35);
    a.callout('Alertmanager', -0.2, P + 1.55, 6.5, true);
    a.callout('Kiali', KX + 0.1, P + 0.3, KZ + 1.15);
    a.callout('Logging operator', -1.4, P + 1.3, 12.3, true);
    a.flow([[0, 0.5, HZ], [-1.2, P + 0.8, 6.4], [TX, P + 3.9, TZ]], { n: 4, speed: 2.0, size: 0.075 });
    a.flow([[TX, P + 3.9, TZ], [0.6, P + 2.6, 9.2], [2.0, P + 1.6, 9.4]], { n: 2, speed: 2.0, size: 0.07, phase: 0.5 });
  }

  root.updateMatrixWorld(true);

  /* ───────── Flow instances ───────── */
  const flowMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), Math.max(1, flowCount));
  flowMesh.frustumCulled = false;
  {
    const white = new THREE.Color(0xffffff);
    const amber = new THREE.Color(PAL.signal);
    for (const d of flowDefs) for (let k = 0; k < d.n; k++) flowMesh.setColorAt(d.first + k, d.amber ? amber : white);
    flowMesh.instanceColor.needsUpdate = true;
  }
  root.add(flowMesh);

  /* ───────── The commit: an amber light that prints each area ───────── */
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,244,214,1)');
    grad.addColorStop(0.18, 'rgba(255,196,92,0.95)');
    grad.addColorStop(0.45, 'rgba(255,178,62,0.35)');
    grad.addColorStop(1, 'rgba(255,178,62,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const orb = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, depthTest: true }));
  orb.renderOrder = 6;
  root.add(orb);
  const TRAIL = 14;
  const trail = [];
  for (let k = 0; k < TRAIL; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, opacity: 0 }));
    s.renderOrder = 6;
    root.add(s);
    trail.push({ s, p: new THREE.Vector3(0, 5, 0) });
  }
  const pulse = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  pulse.rotation.x = -Math.PI / 2;
  pulse.renderOrder = 4;
  root.add(pulse);
  let pulseT = 9;

  const HUB_TOP = new THREE.Vector3(0, 5.3, 0);
  const printPos = (i, b, out) => {
    const a = areas[i];
    const ang = b * TAU * 2.1 + i * 1.3;
    const rad = lerp(3.1, 0.7, b);
    out.set(Math.cos(ang) * rad, P + 0.2 + b * (a.top + 0.25), 9.3 + Math.sin(ang) * rad * 0.85);
    return out.applyMatrix4(a.group.matrixWorld);
  };
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const cyl = (from, to, g, lift, out) => {
    const r0 = Math.hypot(from.x, from.z);
    const r1 = Math.hypot(to.x, to.z);
    let a0 = Math.atan2(from.x, from.z);
    let a1 = Math.atan2(to.x, to.z);
    if (r0 < 0.5) a0 = a1;
    if (r1 < 0.5) a1 = a0;
    while (a1 - a0 > Math.PI) a1 -= TAU;
    while (a1 - a0 < -Math.PI) a1 += TAU;
    const a = lerp(a0, a1, g);
    const r = lerp(r0, r1, g);
    return out.set(Math.sin(a) * r, lerp(from.y, to.y, g) + Math.sin(Math.PI * g) * lift, Math.cos(a) * r);
  };
  const orbAt = (t, time, out) => {
    const u = t + 0.64;
    const i = Math.floor(u);
    if (u < 1) return cyl(HUB_TOP, printPos(1, 0, _a), smooth(0.66, 1, u), 1.2, out);
    if (i > N) return out.copy(HUB_TOP);
    const f = u - i;
    if (f <= 0.54) return printPos(i, areaBuild(i, t), out);
    printPos(i, 1, _a);
    if (i < N) printPos(i + 1, 0, _b); else _b.copy(HUB_TOP);
    return cyl(_a, _b, smooth(0.74, 1, f), 2.2, out);
  };

  /* ───────── Camera path ───────── */
  const key = (az, R, H, laz, lr, ly, ox, oy = 0) => ({ az, R, H, laz, lr, ly, ox, oy });
  const keys = [];
  keys[0] = key(angleOf(1) - 0.62, 58.5, 38.3, angleOf(1) - 0.2, 1.5, 0.6, 0.24);
  for (let i = 1; i <= N; i++) keys[i] = key(angleOf(i) + 0.34, 34, 12.8, angleOf(i) + 0.02, 9.9 + SHIFT, 1.2, 0.21);
  keys[T_SYNCED] = key(angleOf(N) + 1.25, 57.5, 57.5, angleOf(N) + 1.25, 0.5, 0.4, 0.235, 0.025);
  keys[T_CONTACT] = key(angleOf(N) + 1.9, 12, 80, angleOf(N) + 1.9, 0, 0, 0.22, 0.03);
  const cam = { ...keys[0] };
  const lookAt = new THREE.Vector3();
  let W = 1;
  let H = 1;
  let aspect = 1;
  let stacked = false;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0, cx: -1, cy: -1, inside: false };

  const placeCamera = (t, time) => {
    const k0 = Math.floor(clamp(t, 0, T_CONTACT - 0.0001));
    const f = clamp(t, 0, T_CONTACT) - k0;
    const A = keys[k0];
    const B = keys[k0 + 1];
    for (const n in cam) cam[n] = lerp(A[n], B[n], f);
    // Narrow screens: step back and move the model into the upper half.
    const whole = 1 - smooth(0, 1, t) + smooth(N + 0.2, N + 1, t); // views that show the whole wheel
    let back = 1;
    let ox = cam.ox;
    let oy = cam.oy;
    if (stacked) {
      // The model sits above the text: no side shift, and far enough back to fit the width.
      back = lerp(Math.max(1.4, 0.9 / aspect), Math.max(1.5, 0.98 / aspect), whole);
      ox = 0;
      oy = lerp(0.2, 0.17, smooth(0, 1, t)) + 0.045 * smooth(N + 0.2, N + 1, t);
    } else {
      // Landscape, but not wide: step back a little and leave the text more room.
      const squeeze = smooth(1.62, 1.2, aspect);
      back = 1 + (0.3 + 0.12 * whole) * squeeze;
      ox += 0.03 * squeeze;
    }
    const R = cam.R * back;
    const Hh = cam.H * back;
    const drift = Math.sin(time * 0.12) * 0.035;
    const az = cam.az + drift + pointer.sx * 0.06;
    camera.position.set(Math.sin(az) * R, Hh + pointer.sy * 1.1, Math.cos(az) * R);
    lookAt.set(Math.sin(cam.laz) * cam.lr, cam.ly, Math.cos(cam.laz) * cam.lr);
    camera.up.set(0, 1, 0);
    camera.lookAt(lookAt);
    const dist = camera.position.distanceTo(lookAt);
    scene.fog.near = dist + 10;
    scene.fog.far = dist + 74;
    camera.setViewOffset(W, H, -ox * W, oy * H, W, H);
  };

  /* ───────── Per-frame update ───────── */
  const dummy = new THREE.Object3D();
  const _v = new THREE.Vector3();
  const _o = new THREE.Vector3();
  let lastOrb = new THREE.Vector3(0, 5.3, 0);
  let screenClock = 0;
  let wasBuilding = 0;


  const drawScreen = (s, time) => {
    const { ctx, c } = s;
    const w = c.width;
    const h = c.height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#dde7ff';
    ctx.lineWidth = 2;
    for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(14, (h * k) / 4); ctx.lineTo(w - 14, (h * k) / 4); ctx.stroke(); }
    const f = (x) => 0.5 + 0.22 * Math.sin(x * 2.1 + s.seed) + 0.14 * Math.sin(x * 5.3 + s.seed * 2) + 0.07 * Math.sin(x * 11.7);
    ctx.beginPath();
    for (let k = 0; k <= 40; k++) {
      const x = 14 + ((w - 28) * k) / 40;
      const y = h - 16 - (h - 34) * f(time * 0.6 + k * 0.16);
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#326ce5';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.lineTo(w - 14, h - 12);
    ctx.lineTo(14, h - 12);
    ctx.closePath();
    ctx.fillStyle = 'rgba(50,108,229,0.14)';
    ctx.fill();
    const y1 = h - 16 - (h - 34) * f(time * 0.6 + 40 * 0.16);
    ctx.fillStyle = '#ffb23e';
    ctx.beginPath();
    ctx.arc(w - 14, y1, 9, 0, TAU);
    ctx.fill();
    s.tex.needsUpdate = true;
  };

  let stats = { ready: 0, total: pods.length, killed: 0, healed: 0 };
  let hovered = null;

  const update = (dt, time, t) => {
    placeCamera(t, time);
    helm.rotation.y = time * 0.18;

    // Areas: raise the build front.
    let building = 0;
    for (let i = 1; i <= N; i++) {
      const a = areas[i];
      const b = areaBuild(i, t);
      a.b = b;
      for (const m of a.mats) m.userData.u.uBuild.value = b;
      a.line.opacity = lerp(0.92, 0.34, smooth(0.5, 1, b));
      for (const d of a.decals) {
        const o = d.m.userData.ready ? smooth(0.86, 1, buildProgress(b, d.delay, a.stagger)) : 0;
        d.m.material.opacity = o;
        d.m.visible = o > 0.01;
      }
      const mo = lerp(0.42, 1, smooth(0.8, 1, b));
      for (const m of a.marks) m.material.opacity = mo;
      if (b > 0.001 && b < 0.999) building = i;
    }
    if (wasBuilding && !building && areas[wasBuilding].b >= 0.999) {
      pulseT = 0;
      pulse.position.copy(areas[wasBuilding].world(0, P + 0.03, 9.3));
    }
    wasBuilding = building;
    pulseT += dt;
    if (pulseT < 1.4) {
      const k = pulseT / 1.4;
      pulse.visible = true;
      pulse.scale.setScalar(lerp(1.2, 7.5, 1 - (1 - k) * (1 - k)));
      pulse.material.opacity = (1 - k) * 0.6;
    } else pulse.visible = false;

    // Area 2: nodes, pods, rolling upgrade.
    {
      const a = areas[2];
      const CY = 5.2;
      const u = (time / CY) % nodes.length;
      const turn = Math.floor(u);
      const p = u - turn;
      const live = a.b >= 1;
      let ready = 0;
      nodes.forEach((n, k) => {
        let fill = buildProgress(a.b, n.delay, a.stagger);
        let lift = 0;
        if (live && k === turn) {
          lift = smooth(0.02, 0.16, p) * (1 - smooth(0.8, 0.96, p));
          fill = p < 0.44 ? 1 - smooth(0.2, 0.4, p) : smooth(0.46, 0.74, p);
        }
        n.fill = fill;
        n.lift = lift;
        n.mat.userData.u.uBuild.value = fill;
      });
      for (const pod of pods) {
        const base = buildProgress(a.b, pod.delay, a.stagger);
        if (pod.state === 'dying') {
          pod.timer += dt;
          pod.own = 1 - smooth(0, 0.32, pod.timer);
          if (pod.timer > 0.34) { pod.state = 'pending'; pod.timer = 0; pod.own = 0; pod.name = podName(pod.workload); }
        } else if (pod.state === 'pending') {
          pod.timer += dt;
          if (pod.timer > 0.6) { pod.state = 'starting'; pod.timer = 0; }
        } else if (pod.state === 'starting') {
          pod.timer += dt;
          pod.own = smooth(0, 0.75, pod.timer);
          if (pod.timer > 0.76) {
            pod.state = 'run';
            pod.own = 1;
            stats.healed++;
            onPod({ type: 'ready', name: pod.name, took: 0.34 + 0.6 + 0.76 });
          }
        }
        const fill = Math.min(base, pod.own);
        pod.fill = fill;
        pod.mat.userData.u.uBuild.value = fill;
        pod.decal.material.opacity = podTex ? smooth(0.9, 1, fill) : 0;
        pod.decal.visible = pod.decal.material.opacity > 0.01;
        pod.hover = lerp(pod.hover, pod === hovered ? 1 : 0, 1 - Math.exp(-dt * 14));
        pod.g.position.y = 0.42 + pod.node.lift * 0.85 + pod.hover * 0.12;
        const sc = 1 + pod.hover * 0.14;
        pod.g.scale.set(sc, 1, sc);
        if (fill >= 1 && pod.state === 'run') ready++;
      }
      stats.ready = ready;
    }

    // Area 3: tokens walk the pipeline, gates light up as they pass.
    {
      const a = areas[3];
      const on = a.b >= 1 ? 1 : 0;
      for (const g of gates) g.glow = Math.max(0, g.glow - dt * 2.2);
      for (const tk of tokens) {
        const u = (time * 0.11 + tk.off) % 1;
        const x = lerp(-4.9, 4.9, u);
        const s = on * 0.46 * smooth(0, 0.06, u) * (1 - smooth(0.94, 1, u));
        tk.m.visible = s > 0.01;
        tk.m.scale.setScalar(Math.max(0.001, s));
        tk.m.position.set(x, P + 0.16 + 0.23, PIPE_Z);
        if (on) for (const g of gates) if (Math.abs(g.x - x) < 0.3) g.glow = 1;
      }
      for (const g of gates) g.lamp.material.opacity = on * g.glow;
    }

    // Area 4: the Argo ring turns.
    argoRing.rotation.z = time * 0.35;
    // Area 6: the vault wheel creeps.
    vaultWheel.rotation.z = Math.sin(time * 0.5) * 0.8;
    // Area 7: the backup clock runs, the on-call lamp blinks twice, then rests.
    clockHand.rotation.z = -time * 0.7;
    {
      const k = (time * 0.55) % 1;
      const blink = Math.max(smooth(0, 0.04, k) * (1 - smooth(0.08, 0.14, k)), smooth(0.2, 0.24, k) * (1 - smooth(0.28, 0.34, k)));
      pager.material.opacity = smooth(0.985, 1, areas[7].b) * (0.2 + 0.8 * blink);
    }
    // Area 8: radar, bars, dashboards, beacon.
    {
      const a = areas[8];
      radar.rotation.y = time * 0.9;
      const on = smooth(0.985, 1, a.b);
      bars.forEach((bar) => {
        const h = on * (0.35 + 1.25 * (0.5 + 0.5 * Math.sin(time * 1.3 + bar.seed) * Math.sin(time * 0.57 + bar.seed * 2.3)));
        bar.m.visible = on > 0.01;
        bar.m.scale.y = Math.max(0.001, h);
        bar.m.position.y = P + 0.14 + h / 2;
      });
      screenClock += dt;
      const redraw = screenClock > 0.09;
      if (redraw) screenClock = 0;
      for (const s of screens) {
        const o = smooth(0.9, 1, buildProgress(a.b, s.delay, a.stagger));
        s.m.material.opacity = o;
        s.m.visible = o > 0.01;
        if (redraw && o > 0.01) drawScreen(s, time);
      }
      beacon.material.opacity = on * (0.25 + 0.75 * smooth(0.6, 1, Math.sin(time * 2.4)));
    }

    // Flows.
    for (const d of flowDefs) {
      const on = d.on();
      for (let k = 0; k < d.n; k++) {
        const u = (time * d.speed / d.route.total + k / d.n + d.phase) % 1;
        d.route.at(u < 0 ? u + 1 : u, _v);
        const s = on * d.size * Math.min(1, Math.sin(Math.PI * clamp(u < 0 ? u + 1 : u)) * 4);
        dummy.position.copy(_v);
        dummy.scale.setScalar(Math.max(0.0001, s));
        dummy.updateMatrix();
        flowMesh.setMatrixAt(d.first + k, dummy.matrix);
      }
    }
    flowMesh.instanceMatrix.needsUpdate = true;

    // The commit light and its trail.
    orbAt(t, time, _o);
    _o.y += Math.sin(time * 2.2) * 0.07;
    orb.position.copy(_o);
    const flick = 1 + Math.sin(time * 9) * 0.05;
    const os = (building ? 2.1 : 1.55) * flick;
    orb.scale.set(os, os, 1);
    const moved = _o.distanceTo(lastOrb);
    for (let k = TRAIL - 1; k > 0; k--) trail[k].p.lerp(trail[k - 1].p, 1 - Math.exp(-dt * 26));
    trail[0].p.lerp(_o, 1 - Math.exp(-dt * 30));
    const speed = clamp(moved / Math.max(dt, 0.001) / 9);
    trail.forEach((tr, k) => {
      const f = 1 - k / TRAIL;
      tr.s.position.copy(tr.p);
      tr.s.material.opacity = f * f * 0.75 * speed;
      const ts = 0.4 + f * 0.9;
      tr.s.scale.set(ts, ts, 1);
    });
    lastOrb.copy(_o);

    // Callouts.
    for (const c of callouts) {
      let vis = 1 - smooth(0.34, 0.5, Math.abs(t - c.key));
      if (c.need) vis *= smooth(0.97, 1, c.need.b);
      if (vis > 0.01) {
        _v.copy(c.world).project(camera);
        if (_v.z > 1 || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1) vis = 0;
        else c.el.style.transform = `translate3d(${((_v.x * 0.5 + 0.5) * W).toFixed(1)}px, ${((-_v.y * 0.5 + 0.5) * H).toFixed(1)}px, 0)`;
      }
      if (Math.abs(vis - c.shown) > 0.004) {
        c.shown = vis;
        c.el.style.opacity = vis.toFixed(3);
      }
    }
  };

  /* ───────── Pointer: hover and delete pods ───────── */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const podMeshes = pods.map((p) => p.mesh);
  const pickPod = () => {
    if (!pointer.inside || areas[2].b < 1) return null;
    ndc.set((pointer.cx / W) * 2 - 1, -(pointer.cy / H) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(podMeshes, false)[0];
    const pod = hit ? hit.object.userData.pod : null;
    return pod && pod.state === 'run' ? pod : null;
  };
  const kill = (pod) => {
    if (!pod || pod.state !== 'run') return false;
    pod.state = 'dying';
    pod.timer = 0;
    stats.killed++;
    pulseT = 0.5;
    pod.g.getWorldPosition(pulse.position);
    pulse.position.y += 0.05;
    onPod({ type: 'deleted', name: pod.name });
    return true;
  };

  /* ───────── Loop ───────── */
  let target = 0;
  let t = 0;
  let time = 0;
  let last = 0;
  let raf = 0;
  let running = false;
  let active = true;
  let frozen = false;
  let slow = 0;
  let fast = 0;
  let shadowsOn = true;

  const render = () => renderer.render(scene, camera);
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    const raw = (now - last) / 1000;
    last = now;
    if (!active) return;
    time += dt;
    t += (target - t) * (1 - Math.exp(-dt * 5.2));
    if (Math.abs(target - t) < 0.0004) t = target;
    pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt * 3));
    pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt * 3));
    hovered = pickPod();
    update(dt, time, t);
    render();
    // Adapt to slow devices: fewer pixels first, then no live shadows.
    if (raw > 0.034) slow++; else fast++;
    if (slow + fast >= 70) {
      if (slow > 42) {
        if (pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.5); renderer.setPixelRatio(pixelRatio); resize(); }
        else if (shadowsOn) { shadowsOn = false; renderer.shadowMap.autoUpdate = false; }
      }
      slow = fast = 0;
    }
  };

  function resize() {
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || window.innerHeight;
    aspect = W / H;
    renderer.setSize(W, H, false);
    camera.aspect = aspect;
    camera.fov = 30;
    camera.updateProjectionMatrix();
    if (frozen) { update(0, time, t); render(); }
  }

  const api = {
    get t() { return t; },
    get stats() { return stats; },
    get hoveredPod() { return hovered; },
    setTarget(v) { target = v; },
    jump(v) { target = t = v; },
    setPointer(nx, ny, cx, cy, inside) { pointer.x = nx; pointer.y = ny; pointer.cx = cx; pointer.cy = cy; pointer.inside = inside; },
    click() { return kill(pickPod()); },
    killRandom() {
      const alive = pods.filter((p) => p.state === 'run' && p.fill >= 1);
      return alive.length ? kill(alive[Math.floor(Math.random() * alive.length)]) : false;
    },
    resize,
    setStacked(v) { stacked = !!v; if (frozen) { update(0, time, t); render(); } },
    setActive(v) { active = v; if (v) last = performance.now(); },
    // Plain view: one still frame of the finished platform.
    freeze(v) {
      frozen = v;
      if (v) {
        stop();
        t = target = T_SYNCED;
        time = 40;
        update(0, time, t);
        update(0, time, t);
        render();
      } else start();
    },
    start, stop,
    dispose() { stop(); renderer.dispose(); },
  };
  function start() {
    if (running || frozen) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  resize();
  update(0, 0, 0);
  render();
  return api;
}
