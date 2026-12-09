// One number drives the page: t.
//   0       hero, the blueprint
//   1 … N   the skill areas, in the order of AREAS (N = 8)
//   N + 1   synced, the finished platform
//   N + 2   contact, the wheel from above
// Both the page chrome and the 3D world read their state from it.

// short: the name in the title block. logos: the tool logos (icons/tools/NAME.svg)
// drawn on the sheet in front of the area's plate.
export const AREAS = [
  { id: 'cloud', name: 'Cloud and infrastructure as code', short: 'Cloud & IaC', logos: ['terraform', 'ansible', 'aws', 'azure'] },
  { id: 'kubernetes', name: 'Kubernetes platform', short: 'Kubernetes', logos: ['kubernetes', 'helm', 'docker'] },
  { id: 'cicd', name: 'CI/CD', short: 'CI/CD', logos: ['gitlab', 'renovate', 'harbor'] },
  { id: 'gitops', name: 'GitOps', short: 'GitOps', logos: ['argo', 'gitlab', 'helm'] },
  { id: 'networking', name: 'Networking', short: 'Networking', logos: ['cilium', 'istio'] },
  { id: 'security', name: 'Security', short: 'Security', logos: ['eso', 'cert-manager', 'dex'] },
  { id: 'resilience', name: 'Resilience', short: 'Resilience', logos: ['velero', 'argo'] },
  { id: 'observability', name: 'Observability', short: 'Observability', logos: ['prometheus', 'grafana', 'kiali', 'logging-operator'] },
];

export const N = AREAS.length;
export const T_HERO = 0;
export const T_SYNCED = N + 1;
export const T_CONTACT = N + 2;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

// How far area i (1-based) is built at time t. It builds while you travel to it.
export function areaBuild(i, t) {
  return smooth(i - 0.64, i - 0.1, t);
}

export function areaState(i, t) {
  const b = areaBuild(i, t);
  return b <= 0.001 ? 'OutOfSync' : b >= 0.999 ? 'Synced' : 'Syncing';
}

export function syncedCount(t) {
  let n = 0;
  for (let i = 1; i <= AREAS.length; i++) if (areaBuild(i, t) >= 0.999) n++;
  return n;
}

/* Scroll position to t. Each anchor is an element with data-key; t equals
   that key when the page is scrolled to the anchor's focus (by default: the
   element centred in the viewport). Between two anchors t rests at the ends,
   so the camera dwells while you read. opts.focus(el) and opts.dwell() let
   the page move the focus and the resting share per layout. */
export function makeScrollMap(elements, opts = {}) {
  let stops = [];
  let lo = 0.12;
  let hi = 0.88;
  const centred = (el) => {
    const r = el.getBoundingClientRect();
    return r.top + window.scrollY + r.height / 2 - window.innerHeight / 2;
  };
  const focusOf = opts.focus || centred;
  const measure = () => {
    [lo, hi] = opts.dwell ? opts.dwell() : [0.12, 0.88];
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    stops = elements.map((el) => {
      const key = Number(el.dataset.key);
      // The hero belongs to the very top.
      const focus = key === 0 ? 0 : focusOf(el);
      return { key, y: Math.min(max, Math.max(0, focus)) };
    }).sort((a, b) => a.key - b.key);
    // Keep stops strictly increasing even on very short pages.
    for (let i = 1; i < stops.length; i++) if (stops[i].y <= stops[i - 1].y) stops[i].y = stops[i - 1].y + 1;
  };
  const at = (y) => {
    if (!stops.length) return 0;
    if (y <= stops[0].y) return stops[0].key;
    for (let i = 1; i < stops.length; i++) {
      if (y <= stops[i].y) {
        const a = stops[i - 1];
        const b = stops[i];
        const p = (y - a.y) / (b.y - a.y);
        return a.key + (b.key - a.key) * smooth(lo, hi, p);
      }
    }
    return stops[stops.length - 1].key;
  };
  return { measure, at };
}
