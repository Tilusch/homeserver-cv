// Page behaviour: scroll drives one number (t), t drives the chrome and the 3D world.

import { AREAS, areaState, syncedCount, makeScrollMap, T_SYNCED } from './timeline.js';

const html = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const canvas = $('#world');
const anchors = $$('[data-key]');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const noHover = window.matchMedia('(hover: none)');
// Same query as the stacked layout in css/site.css.
const STACKED = window.matchMedia('(max-width: 47.9rem), (max-aspect-ratio: 1/1)');

/* Where the page is scrolled to when an anchor is "reached".
   Wide screens: the section sits in the middle, the model beside its card.
   Phones: the model owns the top of the screen, so a section is reached
   when its card has risen into the lower part. */
const CARD = { station: ['.sheet', 0.56], synced: ['.synced-copy', 0.56], contact: ['.contact-copy', 0.5] };
function focusY(el) {
  const r = el.getBoundingClientRect();
  if (STACKED.matches) {
    const kind = Object.keys(CARD).find((k) => el.classList.contains(k));
    const card = kind && $(CARD[kind][0], el);
    if (card) return Math.max(0, card.getBoundingClientRect().top + window.scrollY - window.innerHeight * CARD[kind][1]);
  }
  return Math.max(0, r.top + window.scrollY + r.height / 2 - window.innerHeight / 2);
}
// Phones see the model between two cards, so t moves in the second half of the way.
const map = makeScrollMap(anchors, { focus: focusY, dwell: () => (STACKED.matches ? [0.5, 1] : [0.12, 0.88]) });

const ui = {
  pill: $('#sync-pill'), pillState: $('#sync-state'), pillCount: $('#sync-count'),
  hud: $('#hud'), hudSheet: $('#hud-sheet'), hudArea: $('#hud-area'), hudState: $('#hud-state'),
  sheets: $$('.station').map((el) => ({ el, state: $('.sheet-state', el), area: Number(el.dataset.area) })),
  wheelLinks: $$('.wheel a'),
  cue: $('#scroll-cue'), tip: $('#pod-tip'),
  plainToggle: $('#plain-toggle'), menuToggle: $('#menu-toggle'), nav: $('#site-nav'),
  navLinks: $$('#site-nav a'),
  podsReady: $('#pods-ready'), podsTotal: $('#pods-total'), podsKilled: $('#pods-killed'), podsHealed: $('#pods-healed'),
  healLog: $('#heal-log'), healHow: $('#heal-how'), healButton: $('#heal-button'),
};

let world = null;
let plain = html.classList.contains('plain');
let target = 0;

const store = {
  get(k) { try { return window.localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { window.localStorage.setItem(k, v); } catch { /* private mode: fine */ } },
};

/* ───────── State of the chrome, from t ───────── */

const shown = { states: [], count: -1, overall: '', current: -1, hud: '' };
const two = (n) => String(n).padStart(2, '0');

function paint(t) {
  let syncing = false;
  for (const s of ui.sheets) {
    const st = areaState(s.area, t);
    if (st === 'Syncing') syncing = true;
    if (shown.states[s.area] !== st) {
      shown.states[s.area] = st;
      s.state.dataset.state = st;
      s.state.textContent = st;
      ui.wheelLinks[s.area - 1].classList.toggle('is-synced', st === 'Synced');
    }
  }
  const count = syncedCount(t);
  const overall = count === AREAS.length ? 'Synced' : syncing || count > 0 ? 'Syncing' : 'OutOfSync';
  if (count !== shown.count || overall !== shown.overall) {
    shown.count = count;
    shown.overall = overall;
    ui.pill.dataset.state = overall;
    ui.pillState.textContent = overall;
    ui.pillCount.textContent = `${count}/${AREAS.length}`;
  }
  // Title block: the sheet you are on. An area owns the stretch in which it is built and read.
  const sheet = t < 0.36 ? 0 : Math.min(AREAS.length + 1, Math.floor(t + 0.64));
  const current = sheet >= 1 && sheet <= AREAS.length ? sheet : -1;
  if (current !== shown.current) {
    shown.current = current;
    ui.wheelLinks.forEach((a, k) => a.classList.toggle('is-current', k + 1 === current));
  }
  const area = sheet === 0 ? 'Overview' : current > 0 ? AREAS[current - 1].short : 'Whole platform';
  const state = sheet === 0 ? 'Desired' : current > 0 ? areaState(current, t) : 'Synced';
  const hud = `${sheet}|${state}`;
  if (hud !== shown.hud) {
    shown.hud = hud;
    ui.hudSheet.textContent = `${two(Math.min(sheet, AREAS.length))}/${two(AREAS.length)}`;
    ui.hudArea.textContent = area;
    ui.hudState.textContent = state;
  }
}

/* ───────── Scroll ───────── */

const navTargets = ui.navLinks.map((a) => ({ a, el: $(a.getAttribute('href')) }));
let covered = false;

function onScroll() {
  target = map.at(window.scrollY);
  if (world && !plain) world.setTarget(target);
  ui.cue.classList.toggle('is-off', window.scrollY > 40 || plain);

  // Which nav entry are we in?
  const mid = window.innerHeight * 0.5;
  let cur = null;
  for (const n of navTargets) if (n.el && n.el.getBoundingClientRect().top <= mid) cur = n;
  for (const n of navTargets) {
    if (n === cur) n.a.setAttribute('aria-current', 'true');
    else n.a.removeAttribute('aria-current');
  }

  // Stop drawing while the paper sections cover the whole stage.
  const first = $('main > .paper').getBoundingClientRect();
  const lastPaper = $('#contact').getBoundingClientRect();
  const nowCovered = first.top <= 0 && lastPaper.top >= window.innerHeight;
  if (nowCovered !== covered) {
    covered = nowCovered;
    if (world) world.setActive(!covered && !document.hidden);
  }
  // The title block belongs to the drawing: hide it while paper is on screen.
  ui.hud.classList.toggle('is-off', first.top < window.innerHeight * 0.75 && lastPaper.top > window.innerHeight * 0.35);
  if (!world || plain) paint(plain ? T_SYNCED : target);
}

function scrollToTarget(el) {
  const behavior = reduceMotion.matches ? 'auto' : 'smooth';
  if (!plain && el.id === 'skills') el = $('#area-cloud');
  if (!plain && el.dataset.key && el.dataset.key !== '0') window.scrollTo({ top: focusY(el), behavior });
  else el.scrollIntoView({ behavior, block: 'start' });
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const el = $(a.getAttribute('href'));
  if (!el) return;
  e.preventDefault();
  scrollToTarget(el);
  ui.nav.classList.remove('is-open');
  ui.menuToggle.setAttribute('aria-expanded', 'false');
  if (a.closest('.skip')) { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
});

ui.menuToggle.addEventListener('click', () => {
  const open = ui.nav.classList.toggle('is-open');
  ui.menuToggle.setAttribute('aria-expanded', String(open));
});

/* ───────── Plain view ───────── */

function setPlain(v, save = true, anchor = true) {
  // Keep the reader in the same section across the layout change.
  const mid = window.innerHeight / 2;
  const here = anchor && [...$$('.station'), ...$$('main > section')].find((el) => {
    const r = el.getBoundingClientRect();
    return r.top <= mid && r.bottom >= mid;
  });
  plain = v;
  html.classList.toggle('plain', v);
  ui.plainToggle.setAttribute('aria-pressed', String(v));
  if (save) store.set('th-plain', v ? '1' : '0');
  if (world) world.freeze(v);
  map.measure();
  if (here && window.scrollY > 10) {
    if (!v && here.dataset.key) window.scrollTo({ top: focusY(here), behavior: 'auto' });
    else here.scrollIntoView({ behavior: 'auto', block: 'start' });
  }
  onScroll();
  if (world && !v) world.jump(target);
  paint(v ? T_SYNCED : target);
}

ui.plainToggle.addEventListener('click', () => setPlain(!plain));

/* ───────── Pods: delete one, watch it come back ───────── */

function onPod(ev) {
  if (ev.type === 'deleted') ui.healLog.textContent = `pod/${ev.name} deleted. Scheduling a replacement…`;
  else ui.healLog.textContent = `pod/${ev.name} is Running, ${ev.took.toFixed(1)} s after the delete. Nobody was paged.`;
}

function paintStats() {
  if (!world) return;
  const s = world.stats;
  if (ui.podsReady.textContent !== String(s.ready)) ui.podsReady.textContent = String(s.ready);
  if (ui.podsKilled.textContent !== String(s.killed)) ui.podsKilled.textContent = String(s.killed);
  if (ui.podsHealed.textContent !== String(s.healed)) ui.podsHealed.textContent = String(s.healed);
}

ui.healButton.addEventListener('click', () => {
  if (!world || !world.killRandom()) ui.healLog.textContent = 'No pod is running yet. Scroll on until the platform is synced.';
});
if (noHover.matches) ui.healHow.textContent = 'Tap a pod in the model to delete it.';

const overStage = (target) => !(target instanceof Element) || !target.closest('.sheet, .bar, .paper, .heal, .foot, .hud, a, button');
let downAt = null;

window.addEventListener('pointermove', (e) => {
  if (!world || plain) return;
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = (e.clientY / window.innerHeight) * 2 - 1;
  world.setPointer(nx, ny, e.clientX, e.clientY, overStage(e.target) && !covered);
  ui.tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 16}px)`;
}, { passive: true });
window.addEventListener('pointerdown', (e) => {
  if (!world || plain) return;
  downAt = [e.clientX, e.clientY];
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = (e.clientY / window.innerHeight) * 2 - 1;
  world.setPointer(e.pointerType === 'mouse' ? nx : 0, e.pointerType === 'mouse' ? ny : 0, e.clientX, e.clientY, overStage(e.target) && !covered);
}, { passive: true });
window.addEventListener('pointerup', (e) => {
  if (!world || plain || !downAt) return;
  const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
  downAt = null;
  if (moved < 8 && overStage(e.target) && !covered) world.click();
}, { passive: true });
document.addEventListener('pointerleave', () => world && world.setPointer(0, 0, -1, -1, false));

/* ───────── Frame: read the world, paint the chrome ───────── */

let tipName = '';
function tick() {
  requestAnimationFrame(tick);
  if (!world || plain || document.hidden) return;
  paint(world.t);
  paintStats();
  const pod = world.hoveredPod;
  const name = pod ? pod.name : '';
  if (name !== tipName) {
    tipName = name;
    html.classList.toggle('can-delete', !!pod);
    ui.tip.classList.toggle('is-on', !!pod && !noHover.matches);
    if (pod) ui.tip.textContent = `pod/${name} · Running · click to delete`;
  }
}

/* ───────── Boot ───────── */

function hasWebGL2() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

async function boot() {
  map.measure();
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
  const remeasure = () => { map.measure(); if (world) { world.setStacked(STACKED.matches); world.resize(); } onScroll(); };
  window.addEventListener('resize', remeasure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(remeasure);
  window.addEventListener('load', remeasure);
  document.addEventListener('visibilitychange', () => world && world.setActive(!document.hidden && !covered));

  const saved = store.get('th-plain');
  const startPlain = saved === '1' || (saved === null && reduceMotion.matches);

  if (!hasWebGL2()) {
    html.classList.add('no-webgl');
    setPlain(true, false, false);
    return;
  }
  setPlain(startPlain, false, false);

  try {
    const { createWorld } = await import('./world.js');
    const lowPower = noHover.matches || (navigator.hardwareConcurrency || 8) <= 4;
    world = createWorld({ canvas, calloutLayer: $('#callouts'), onPod, lowPower });
    world.setStacked(STACKED.matches);
    ui.podsTotal.textContent = String(world.stats.total);
    if (plain) world.freeze(true);
    else { world.jump(target); world.start(); }
    html.classList.add('world-ready');
    requestAnimationFrame(tick);
  } catch (err) {
    console.error('3D world unavailable:', err);
    html.classList.add('no-webgl');
    setPlain(true, false, false);
  }
}

boot();
