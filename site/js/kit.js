// Model kit: maths helpers, the "build" material and a geometry batcher.
// Everything in the world is made from a handful of primitives that are
// merged per area into one mesh plus one set of outline segments.

import * as THREE from './vendor/three.bundle.min.js';
import { LineSegments2, LineSegmentsGeometry, LineMaterial } from './vendor/three.bundle.min.js';

export { THREE };

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeOutBack = (t) => {
  const c = 1.70158;
  const u = clamp(t) - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};

// Colours. The sheet is Kubernetes blue; the model is paper white.
export const PAL = {
  sheet: '#326ce5',
  plate: '#3a70dc',
  ghostDark: '#2c62d8',
  ghostLit: '#4c82f0',
  paper: '#ffffff',
  ink: '#0b1d4f',
  signal: '#ffb23e',
};

// Uniforms shared by every build material.
export const shared = {
  uGhostDark: { value: new THREE.Color(PAL.ghostDark) },
  uGhostLit: { value: new THREE.Color(PAL.ghostLit) },
  uSignal: { value: new THREE.Color(PAL.signal) },
  uGhostDir: { value: new THREE.Vector3(-0.42, 0.8, 0.43).normalize() },
};

/* The build material.
   A lit white material with one extra idea: every object knows its own base
   and height (aSpan) and a delay (aDelay). As the group's uBuild goes from
   0 to 1, each object is "printed" from its base upward, one after another,
   with an amber line at the printing edge. Above the edge it is still a
   ghost, drawn in sheet blue. */
const BUILD_VERT_PARS = `
  attribute float aDelay;
  attribute vec2 aSpan;
  uniform float uBuild;
  uniform float uStagger;
  varying float vP;
  varying float vH;
  varying float vSpanH;`;
const BUILD_VERT = `
  vP = clamp(uBuild * (1.0 + uStagger) - aDelay * uStagger, 0.0, 1.0);
  vH = (transformed.y - aSpan.x) / max(aSpan.y, 0.0001);
  vSpanH = aSpan.y;`;
const BUILD_FRAG_PARS = `
  varying float vP;
  varying float vH;
  varying float vSpanH;`;

export function makeBuildMaterial({ color = PAL.paper, stagger = 2.2 } = {}) {
  const uniforms = {
    uBuild: { value: 0 },
    uStagger: { value: stagger },
    uGhostDark: shared.uGhostDark,
    uGhostLit: shared.uGhostLit,
    uSignal: shared.uSignal,
    uGhostDir: shared.uGhostDir,
  };
  const mat = new THREE.MeshLambertMaterial({
    color,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 2,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${BUILD_VERT_PARS}
        varying vec3 vWorldN;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vWorldN = mat3(modelMatrix) * objectNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${BUILD_VERT}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${BUILD_FRAG_PARS}
        uniform vec3 uGhostDark;
        uniform vec3 uGhostLit;
        uniform vec3 uSignal;
        uniform vec3 uGhostDir;
        varying vec3 vWorldN;`)
      .replace('#include <opaque_fragment>', `
        float bFront = vP * 1.04 - 0.02;
        float bBuilt = step(vH, bFront);
        float bBand = bBuilt * (1.0 - smoothstep(0.0, 0.13, (bFront - vH) * vSpanH)) * (1.0 - smoothstep(0.9, 1.0, vP));
        float bLit = clamp(dot(normalize(vWorldN), uGhostDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 bGhost = mix(uGhostDark, uGhostLit, bLit * bLit);
        outgoingLight = mix(bGhost, outgoingLight, bBuilt);
        outgoingLight = mix(outgoingLight, uSignal, bBand);
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'build-v2';
  mat.userData.u = uniforms;
  return mat;
}

// Shadow pass twin: unbuilt fragments cast no shadow.
export function makeBuildDepthMaterial(uniforms) {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBuild = uniforms.uBuild;
    shader.uniforms.uStagger = uniforms.uStagger;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${BUILD_VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${BUILD_VERT}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${BUILD_FRAG_PARS}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vH > vP * 1.04 - 0.02) discard;`);
  };
  mat.customProgramCacheKey = () => 'build-depth-v2';
  return mat;
}

// The same timing as the shader, for things animated from JavaScript.
export const buildProgress = (b, delay, stagger) => clamp(b * (1 + stagger) - delay * stagger);

export function makeLineMaterial({ color = PAL.paper, width = 1.3, opacity = 0.92 } = {}) {
  return new LineMaterial({
    color: new THREE.Color(color).getHex(),
    linewidth: width,
    transparent: true,
    opacity,
    fog: true,
    depthWrite: false,
  });
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);
const _p = new THREE.Vector3();

/* Batch: add primitives, get one mesh and one outline. All helpers take the
   BASE of the object as y, because everything here stands on something. */
export class Batch {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.delay = [];
    this.span = [];
    this.edge = [];
    this.top = 0;
  }

  add(geo, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ');
    _q.setFromEuler(_e);
    _p.set(o.x || 0, o.y || 0, o.z || 0);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    if (!o.smooth) g.computeVertexNormals();
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    const delay = o.delay || 0;
    // Each object prints from its own base to its own top, unless told to
    // share a span with its neighbours (o.span = [base, height]).
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 1; i < pos.length; i += 3) { if (pos[i] < lo) lo = pos[i]; if (pos[i] > hi) hi = pos[i]; }
    const base = o.span ? o.span[0] : lo;
    const height = o.span ? o.span[1] : hi - lo;
    for (let i = 0; i < pos.length; i += 3) {
      this.pos.push(pos[i], pos[i + 1], pos[i + 2]);
      this.nor.push(nor[i], nor[i + 1], nor[i + 2]);
      this.delay.push(delay);
      this.span.push(base, height);
    }
    if (hi > this.top) this.top = hi;
    if (o.edges !== false) {
      const eg = new THREE.EdgesGeometry(g, o.edgeAngle ?? 28);
      const ep = eg.attributes.position.array;
      for (let i = 0; i < ep.length; i++) this.edge.push(ep[i]);
      eg.dispose();
    }
    g.dispose();
    if (geo !== g) geo.dispose();
    return this;
  }

  box(w, h, d, x, y, z, o = {}) {
    return this.add(new THREE.BoxGeometry(w, h, d), { ...o, x, y: y + h / 2, z });
  }

  // n-sided prism. With seven sides it is the Kubernetes heptagon, point to -Z.
  prism(r, h, x, y, z, o = {}) {
    const sides = o.sides || 7;
    const geo = new THREE.CylinderGeometry(o.rTop ?? r, r, h, sides, 1, false, Math.PI);
    return this.add(geo, { smooth: sides > 12, ...o, x, y: y + h / 2, z });
  }

  // A ring with a square profile, standing in the XY plane unless rotated.
  ring(R, tube, x, y, z, o = {}) {
    const geo = new THREE.TorusGeometry(R, tube, o.radial || 4, o.sides || 7);
    geo.rotateZ(Math.PI / 2 + (o.spin || 0));
    return this.add(geo, { edgeAngle: 20, ...o, x, y, z });
  }

  // An arc between two points, as a thin tube plus one outline polyline.
  arc(a, b, lift, radius = 0.05, o = {}) {
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    mid.y += lift;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    this.add(new THREE.TubeGeometry(curve, 20, radius, 5, false), { ...o, edges: false, smooth: true });
    const pts = curve.getPoints(20);
    for (let i = 0; i < pts.length - 1; i++) {
      this.edge.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
    }
    return curve;
  }

  // Flat polygon in the XZ plane, extruded upward.
  slab(points, h, y, o = {}) {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    return this.add(geo, { ...o, y });
  }

  segment(x1, y1, z1, x2, y2, z2) {
    this.edge.push(x1, y1, z1, x2, y2, z2);
    return this;
  }

  build(material, lineMaterial, { shadow = true } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aDelay', new THREE.Float32BufferAttribute(this.delay, 1));
    g.setAttribute('aSpan', new THREE.Float32BufferAttribute(this.span, 2));
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    if (material.userData.u && shadow) mesh.customDepthMaterial = makeBuildDepthMaterial(material.userData.u);
    let lines = null;
    if (lineMaterial && this.edge.length) {
      const lg = new LineSegmentsGeometry();
      lg.setPositions(this.edge);
      lines = new LineSegments2(lg, lineMaterial);
      lines.renderOrder = 2;
    }
    return { mesh, lines, top: this.top };
  }
}

// A polyline you can walk along at constant speed.
export class Route {
  constructor(points) {
    this.points = points;
    this.len = [0];
    for (let i = 1; i < points.length; i++) this.len.push(this.len[i - 1] + points[i].distanceTo(points[i - 1]));
    this.total = this.len[this.len.length - 1];
  }
  at(u, out) {
    const d = clamp(u) * this.total;
    let i = 1;
    while (i < this.len.length - 1 && this.len[i] < d) i++;
    const a = this.points[i - 1];
    const b = this.points[i];
    const seg = this.len[i] - this.len[i - 1] || 1;
    return out.lerpVectors(a, b, (d - this.len[i - 1]) / seg);
  }
}

// Rasterise an icon into a texture: a Kubernetes icon ('pod') or a tool logo ('tools/argo').
// Tool logos are square and keep their own colours. With plate: true the logo sits on a white
// heptagon, like a paper token, so it also reads on the blue sheet.
const iconCache = new Map();
export function loadIcon(name, size = 256, { plate = false } = {}) {
  const key = `${name}|${size}|${plate}`;
  if (iconCache.has(key)) return iconCache.get(key);
  const url = new URL(`../icons/${name}.svg`, import.meta.url).href;
  const square = name.startsWith('tools/');
  const draw = (src) => new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = size;
        c.height = square ? size : Math.round(size * 17.5 / 18.035);
        const ctx = c.getContext('2d');
        if (plate) {
          // The heptagon of the Kubernetes icons, point up, with softly rounded corners.
          const soft = size * 0.05;
          const R = size / 2 - soft / 2 - 1;
          const cy = size / 2 + R * 0.05;
          ctx.beginPath();
          for (let k = 0; k < 7; k++) {
            const t = (k / 7) * Math.PI * 2;
            ctx.lineTo(size / 2 + Math.sin(t) * (R - soft / 2), cy - Math.cos(t) * (R - soft / 2));
          }
          ctx.closePath();
          ctx.fillStyle = '#fff';
          ctx.strokeStyle = '#fff';
          ctx.lineJoin = 'round';
          ctx.lineWidth = soft;
          ctx.fill();
          ctx.stroke();
          const s = size * 0.7;
          ctx.drawImage(img, (size - s) / 2, cy - s / 2 - size * 0.012, s, s);
        } else {
          ctx.drawImage(img, 0, 0, c.width, c.height);
        }
        ctx.getImageData(0, 0, 1, 1); // throws if the canvas is tainted; WebGL would refuse it too
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        resolve(tex);
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
  // The SVG goes in as a data URL, so the canvas stays readable even inside a sandboxed frame.
  const promise = fetch(url)
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((svg) => draw(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))
    .catch(() => draw(url));
  iconCache.set(key, promise);
  return promise;
}

// Size of an icon plane whose heptagon has circumradius r (icon box is 18.035 x 17.5, R = 9.2).
export const iconPlane = (r) => ({ w: (18.035 / 9.2) * r, h: (17.5 / 9.2) * r, dy: ((9.2 - 8.75) / 9.2) * r });
// Size of a tool logo that sits inside a heptagon of circumradius r (logos are square).
export const logoPlane = (r) => ({ w: 1.42 * r, h: 1.42 * r, dy: 0 });
